import type { DayStat, Progress, Settings } from "./store";
import type { CardState, Grade } from "./srs";

export interface Stamp { at: number; id: string }
export interface ReviewEvent extends Stamp { grade: Grade; retention: number; dueNow: boolean }
export interface ReviewJournal { version: 1; base: Omit<CardState, "journal"> | null; events: ReviewEvent[]; epoch?: Stamp }
export interface DayJournal { base: DayStat; events: (Stamp & { delta: DayStat })[] }
export interface ProgressSync { version: 1; clocks: Record<string, Stamp>; days: Record<string, DayJournal> }
export const syncKey = (...path: string[]) => JSON.stringify(path);
let localClock = 0;
export const newStamp = (at?: number): Stamp => {
  // Consecutive local writes cannot reverse order within the same millisecond.
  if (at === undefined) { localClock = Math.max(Date.now(), localClock + 1); at = localClock; }
  return { at, id: crypto.randomUUID() };
};
export const compareStamps = (a: Stamp, b: Stamp) => a.at - b.at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
export const withoutJournal = (card: CardState): Omit<CardState, "journal"> => {
  const { journal: _, ...plain } = card; return plain;
};
export function validStamp(v: unknown): v is Stamp {
  if (!v || typeof v !== "object") return false;
  const s = v as Stamp;
  return Number.isSafeInteger(s.at) && s.at >= 0 && typeof s.id === "string" && s.id.length > 0 && s.id.length <= 160;
}
const validDay = (v: unknown): v is DayStat => !!v && typeof v === "object" &&
  ["n", "r", "c", "t"].every((key) => Number.isFinite((v as Record<string, number>)[key]) && (v as Record<string, number>)[key] >= 0);
export function validSync(v: unknown): v is ProgressSync {
  if (!v || typeof v !== "object") return false;
  const s = v as ProgressSync;
  return s.version === 1 && !!s.clocks && !Array.isArray(s.clocks) && typeof s.clocks === "object" &&
    Object.entries(s.clocks).every(([key, value]) => {
      try {
        const path = JSON.parse(key);
        return Array.isArray(path) && ["word", "bookmark", "sentenceBookmark", "courseReview", "courseReset", "setting"].includes(path[0]) &&
          path.length === (path[0] === "sentenceBookmark" ? 3 : 2) &&
          path.every((p) => typeof p === "string" && !!p && p.length <= 2000 && p !== "__proto__") && validStamp(value);
      }
      catch { return false; }
    }) && !!s.days && !Array.isArray(s.days) && typeof s.days === "object" &&
    Object.entries(s.days).every(([day, log]) => /^\d{4}-\d{2}-\d{2}$/.test(day) && log && validDay(log.base) &&
      Array.isArray(log.events) && log.events.every((event) => validStamp(event) && validDay(event.delta)));
}
export function validReviewJournal(v: unknown, validCard: (v: unknown) => boolean): v is ReviewJournal {
  if (!v || typeof v !== "object") return false;
  const j = v as ReviewJournal;
  return j.version === 1 && (j.epoch === undefined || validStamp(j.epoch)) &&
    (j.base === null || (typeof j.base === "object" && !("journal" in j.base) && validCard(j.base))) &&
    Array.isArray(j.events) && j.events.every((event) => validStamp(event) && [1, 2, 3, 4].includes(event.grade) &&
      Number.isFinite(event.retention) && event.retention >= .7 && event.retention <= .97 && typeof event.dueNow === "boolean");
}
/** Clocks survive removals; missing list members with newer clocks are tombstones. */
export function registerValues(progress: Progress, settings?: Settings): Map<string, unknown> {
  const values = new Map<string, unknown>();
  const manual = new Set(progress.ngslKnown), contextual = new Set(progress.contextKnown);
  const ids = new Set([...Object.keys(progress.cards), ...progress.ngslKnown, ...progress.contextKnown]);
  for (const id of ids) values.set(syncKey("word", id), [manual.has(id), contextual.has(id)]);
  for (const id of progress.bookmarks) values.set(syncKey("bookmark", id), true);
  for (const [course, ids] of Object.entries(progress.courseBookmarks))
    for (const id of ids) values.set(syncKey("sentenceBookmark", course, id), true);
  for (const id of Object.keys(progress.ethanCards)) values.set(syncKey("courseReview", id), true);
  if (settings) for (const [key, value] of Object.entries(settings))
    if (key !== "onboarded") values.set(syncKey("setting", key), value);
  return values;
}
export const absentValue = (key: string): unknown => JSON.parse(key)[0] === "word" ? [false, false] : false;
export const equalValue = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** Attach at the existing store boundary, without a separate event bus. */
export function trackProgressChange(before: Progress, after: Progress, stamp = newStamp()): Progress {
  if (before === after) return after;
  const sync: ProgressSync = { version: 1, clocks: { ...before.sync?.clocks, ...after.sync?.clocks }, days: { ...before.sync?.days, ...after.sync?.days } };
  const left = registerValues(before), right = registerValues(after);
  for (const key of new Set([...left.keys(), ...right.keys()])) {
    const path = JSON.parse(key) as string[];
    const cardChanged = path[0] === "word" && before.cards[path[1]] !== after.cards[path[1]];
    if (cardChanged || !equalValue(left.get(key) ?? absentValue(key), right.get(key) ?? absentValue(key))) sync.clocks[key] = stamp;
    if (path[0] === "courseReview" && !Object.hasOwn(before.ethanCards, path[1]) && after.ethanCards[path[1]] === null)
      sync.clocks[syncKey("courseReset", path[1])] = stamp;
  }
  for (const day of new Set([...Object.keys(before.days), ...Object.keys(after.days)])) {
    const zero = { n: 0, r: 0, c: 0, t: 0 };
    const old = before.days[day] ?? zero, next = after.days[day] ?? zero;
    if (equalValue(old, next)) continue;
    const delta = { n: next.n - old.n, r: next.r - old.r, c: next.c - old.c, t: next.t - old.t };
    if (Object.values(delta).some((n) => n < 0)) throw new Error("学习统计减少，不能作为普通同步操作；请保留备份后处理重置。");
    const log = sync.days[day] ?? { base: { ...old }, events: [] };
    sync.days[day] = { base: log.base, events: [...log.events, { ...stamp, delta }] };
  }
  const typing = after.typing === before.typing ? after.typing : after.typing.map((round, index) =>
    round.id || before.typing.includes(round) ? round : { ...round, id: `${stamp.id}:${index}` });
  let ethanCards = after.ethanCards;
  for (const [id, card] of Object.entries(after.ethanCards)) {
    const epoch = sync.clocks[syncKey("courseReset", id)];
    if (epoch && card?.journal && !card.journal.epoch && card !== before.ethanCards[id]) {
      if (ethanCards === after.ethanCards) ethanCards = { ...ethanCards };
      ethanCards[id] = { ...card, journal: { ...card.journal, epoch } };
    }
  }
  return { ...after, ethanCards, typing, sync };
}
export function trackSettingsChange(progress: Progress, before: Settings, after: Settings, stamp = newStamp()): Progress {
  const clocks = { ...progress.sync?.clocks };
  for (const key of Object.keys(after) as (keyof Settings)[])
    if (key !== "onboarded" && before[key] !== after[key]) clocks[syncKey("setting", key)] = stamp;
  return { ...progress, sync: { version: 1, clocks, days: progress.sync?.days ?? {} } };
}
