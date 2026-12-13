import { emptyProgress, sanitizeProgress, sanitizeSettings, type DayStat, type Progress, type Settings } from "./store";
import { replayReview, type CardState } from "./srs";
import { mergeStudyRecords, validStudyRecord } from "./studyRecords";
import { absentValue, compareStamps, registerValues, syncKey, validSync, withoutJournal,
  type DayJournal, type ProgressSync, type ReviewEvent, type Stamp } from "./progressSync";

export interface ProgressBackup { app: "word-atlas"; version: 2; exported: string; progress: Progress; settings: Settings }
export class MergeConflict extends Error {
  constructor(public readonly conflicts: string[]) { super("无法自动合并：\n" + conflicts.join("\n")); }
}
const canonical = (value: unknown): string => JSON.stringify(value, (_, v) => v && typeof v === "object" && !Array.isArray(v)
  ? Object.fromEntries(Object.keys(v).sort().map((key) => [key, v[key]])) : v);
const same = (a: unknown, b: unknown) => canonical(a) === canonical(b);
const sorted = (values: Iterable<string>) => [...new Set(values)].sort();
const zeroDay = (): DayStat => ({ n: 0, r: 0, c: 0, t: 0 });

export function parseProgressBackup(text: string): ProgressBackup {
  const raw = JSON.parse(text, (key, value) => { if (key === "__proto__") throw new Error("备份包含无效对象键。"); return value; });
  if (!raw || raw.app !== "word-atlas" || raw.version !== 2 || raw.progress?.version !== 2 ||
      typeof raw.progress.datasetId !== "string" || !raw.settings || typeof raw.settings !== "object" || Array.isArray(raw.settings) ||
      !Number.isFinite(Date.parse(raw.exported))) throw new Error("不是有效的词光 v2 备份。");
  if (raw.progress.sync !== undefined && !validSync(raw.progress.sync)) throw new Error("同步记录损坏或版本不兼容。");
  if (raw.progress.studyRecords !== undefined && (!raw.progress.studyRecords || typeof raw.progress.studyRecords !== "object" ||
    Array.isArray(raw.progress.studyRecords) || !Object.entries(raw.progress.studyRecords).every(([key, value]) => validStudyRecord(key, value)))) throw new Error("句子学习记录无效。");
  const progress = sanitizeProgress(raw.progress, raw.progress.datasetId);
  // Older sync services kept the clock but omitted the new setting. The
  // default injected by sanitizeSettings is not a write carrying that clock.
  if (progress.sync && !Object.hasOwn(raw.settings, "finishExample")) {
    const clocks = { ...progress.sync.clocks };
    delete clocks[syncKey("setting", "finishExample")];
    progress.sync = { ...progress.sync, clocks };
  }
  for (const field of ["cards", "ethanCards"] as const) {
    if (!raw.progress[field] || Array.isArray(raw.progress[field]) || typeof raw.progress[field] !== "object" ||
        Object.keys(raw.progress[field]).length !== Object.keys(progress[field]).length) throw new Error(`${field} 含无效记录，拒绝静默丢弃。`);
    for (const [id, card] of Object.entries(progress[field])) if (card?.journal && !same(withoutJournal(card), replayCard(card.journal.base, card.journal.events)))
      throw new Error(`${field}/${id} 的复习日志与排程不一致。`);
  }
  for (const [day, log] of Object.entries(progress.sync?.days ?? {}))
    if (!same(progress.days[day] ?? zeroDay(), replayDay(log))) throw new Error(`${day} 的统计日志与累计值不一致。`);
  return { app: "word-atlas", version: 2, exported: raw.exported, progress: { ...progress, pausedDaily: undefined, pausedReading: undefined, session: null }, settings: sanitizeSettings(raw.settings) };
}

function uniqueEvents<T extends Stamp>(events: T[]): T[] {
  const byId = new Map<string, T>();
  for (const event of events) {
    const old = byId.get(event.id);
    if (old && !same(old, event)) throw new Error(`操作 ID ${event.id} 内容冲突。`);
    byId.set(event.id, event);
  }
  return [...byId.values()].sort(compareStamps);
}
function replayCard(base: Omit<CardState, "journal"> | null, input: ReviewEvent[]): CardState | undefined {
  let result = base ?? undefined;
  for (const event of uniqueEvents(input)) {
    if (event.at < (result?.last ?? 0)) throw new Error("复习事件早于共同排程基线，不能重放。");
    result = replayReview(result, event.grade, event.at, event.retention, event.dueNow);
  }
  return result;
}
function replayDay(log: DayJournal): DayStat {
  return uniqueEvents(log.events).reduce((sum, event) => ({ n: sum.n + event.delta.n, r: sum.r + event.delta.r,
    c: sum.c + event.delta.c, t: sum.t + event.delta.t }), { ...log.base });
}

/** No export timestamp is substituted for a missing operation timestamp. */
export function mergeProgressBackups(left: ProgressBackup, right: ProgressBackup, baseline?: ProgressBackup): ProgressBackup {
  const dataset = left.progress.datasetId;
  if (right.progress.datasetId !== dataset || (baseline && baseline.progress.datasetId !== dataset)) throw new Error("不能合并不同词库。");
  const conflicts: string[] = [];
  const lp = left.progress, rp = right.progress, bp = baseline?.progress;
  const output = emptyProgress(dataset);
  try { if (lp.studyRecords || rp.studyRecords) output.studyRecords = mergeStudyRecords(lp.studyRecords, rp.studyRecords, bp?.studyRecords); }
  catch (error) { conflicts.push((error as Error).message); }
  const settings = { ...left.settings };
  const sync: ProgressSync = { version: 1, clocks: {}, days: {} };
  const pick = <T,>(path: string, a: T, b: T, base?: T, ac?: Stamp, bc?: Stamp): T => {
    if (ac || bc) {
      if (ac && bc && compareStamps(ac, bc) === 0 && !same(a, b)) { conflicts.push(`${path}：相同操作标识但值不同`); return a; }
      return !bc || (ac && compareStamps(ac, bc) > 0) ? a : b;
    }
    if (same(a, b)) return a;
    if (baseline && same(a, base)) return b;
    if (baseline && same(b, base)) return a;
    conflicts.push(`${path}：旧记录没有操作时间或共同历史`); return a;
  };
  const lv = registerValues(lp, left.settings), rv = registerValues(rp, right.settings);
  const bv = bp && registerValues(bp, baseline?.settings);
  for (const key of sorted([...lv.keys(), ...rv.keys(), ...Object.keys(lp.sync?.clocks ?? {}), ...Object.keys(rp.sync?.clocks ?? {})])) {
    const a = lp.sync?.clocks[key], b = rp.sync?.clocks[key];
    const value = pick(key, lv.get(key) ?? absentValue(key), rv.get(key) ?? absentValue(key), bv?.get(key) ?? absentValue(key), a, b);
    if (a || b) sync.clocks[key] = !b || (a && compareStamps(a, b) > 0) ? a! : b;
    const [kind, id, unit] = JSON.parse(key) as string[];
    if (kind === "word") { const [manual, context] = value as boolean[]; if (manual) output.ngslKnown.push(id); if (context) output.contextKnown.push(id); }
    if (kind === "bookmark" && value) output.bookmarks.push(id);
    if (kind === "sentenceBookmark" && value) (output.courseBookmarks[id] ??= []).push(unit);
    if (kind === "courseReview" && value) output.ethanCards[id] = null;
    if (kind === "setting" && Object.hasOwn(settings, id)) Object.assign(settings, { [id]: value });
  }
  const mergeCard = (path: string, a: CardState | undefined, b: CardState | undefined, base?: CardState): CardState | undefined => {
    if (!a || !b) {
      if (base) conflicts.push(`${path}：旧卡缺失，可能发生了清空或不完整导出；不能把重置当成普通合并`);
      return a ?? b;
    }
    const aj = a.journal, bj = b.journal;
    if (aj || bj) {
      const common = aj?.base ?? (aj ? null : withoutJournal(a));
      const other = bj?.base ?? (bj ? null : withoutJournal(b));
      if (same(common, other)) {
        const events = uniqueEvents([...(aj?.events ?? []), ...(bj?.events ?? [])]);
        const card = replayCard(common, events);
        return card && { ...card, journal: { version: 1, base: common, events } };
      }
      if (same(a, base)) return b;
      if (same(b, base)) return a;
      conflicts.push(`${path}：复习日志的起始排程不同，需要共同基线`); return a;
    }
    return pick(path, a, b, base);
  };
  if (lp.readingSources || rp.readingSources) {
    output.readingSources = {};
    for (const key of sorted([...Object.keys(lp.readingSources ?? {}), ...Object.keys(rp.readingSources ?? {})])) {
      const a = lp.readingSources?.[key], b = rp.readingSources?.[key];
      output.readingSources[key] = !a ? b! : !b ? a : canonical(a) < canonical(b) ? a : b;
    }
  }
  for (const id of sorted([...Object.keys(lp.personal ?? {}), ...Object.keys(rp.personal ?? {})])) {
    const a = lp.personal?.[id], b = rp.personal?.[id];
    const entry = !a ? b! : !b ? a : (a.changed??0)!==(b.changed??0) ? ((a.changed??0)>(b.changed??0)?a:b) : canonical(a)<canonical(b)?a:b;
    (output.personal ??= {})[id] = { ...entry, card: mergeCard(id, a?.card, b?.card, bp?.personal?.[id]?.card) };
  }
  for (const id of sorted([...Object.keys(lp.cards), ...Object.keys(rp.cards)])) {
    const card = mergeCard(`cards/${id}`, lp.cards[id], rp.cards[id], bp?.cards[id]);
    if (card) output.cards[id] = card;
  }
  for (const id of Object.keys(output.ethanCards)) {
    const a = lp.ethanCards[id], b = rp.ethanCards[id];
    const reset = sync.clocks[syncKey("courseReset", id)];
    if (reset) {
      if ([a, b].some((card) => card && !card.journal && (card.last ?? 0) >= reset.at)) {
        conflicts.push(`ethanCards/${id}：重新加入后缺少复习日志`); continue;
      }
      // Membership generations, rather than millisecond cutoffs, distinguish fresh
      // enrollment from stale reviews (including reviews in the same millisecond).
      const logs = [a, b].flatMap((card) => card?.journal?.epoch && same(card.journal.epoch, reset) ? [card.journal] : []);
      const initial = logs[0]?.base ?? null;
      if (logs.some((log) => !same(log.base, initial))) { conflicts.push(`ethanCards/${id}：同一加入代次的复习基线不同`); continue; }
      const events = uniqueEvents(logs.flatMap((log) => log.events));
      const card = replayCard(initial, events);
      output.ethanCards[id] = card ? { ...card, journal: { version: 1, base: initial, events, epoch: reset } } : null;
      continue;
    }
    // A later enrollment with a fresh null card intentionally restarts the course schedule.
    const ac = lp.sync?.clocks[syncKey("courseReview", id)], bc = rp.sync?.clocks[syncKey("courseReview", id)];
    if (a !== undefined && ac && ac.at > (b?.last ?? 0)) output.ethanCards[id] = a;
    else if (b !== undefined && bc && bc.at > (a?.last ?? 0)) output.ethanCards[id] = b;
    else if (a === undefined) output.ethanCards[id] = b ?? null;
    else if (b === undefined) output.ethanCards[id] = a;
    else output.ethanCards[id] = mergeCard(`ethanCards/${id}`, a ?? undefined, b ?? undefined, bp?.ethanCards[id] ?? undefined) ?? null;
  }
  for (const day of sorted([...Object.keys(lp.days), ...Object.keys(rp.days)])) {
    const a = lp.days[day] ?? zeroDay(), b = rp.days[day] ?? zeroDay();
    const al = lp.sync?.days[day], bl = rp.sync?.days[day];
    if (!Object.hasOwn(lp.days, day) && !bp?.days[day]) { output.days[day] = b; if (bl) sync.days[day] = bl; continue; }
    if (!Object.hasOwn(rp.days, day) && !bp?.days[day]) { output.days[day] = a; if (al) sync.days[day] = al; continue; }
    if (al || bl) {
      const common = al?.base ?? a, other = bl?.base ?? b;
      if (same(common, other)) {
        const log = { base: common, events: uniqueEvents([...(al?.events ?? []), ...(bl?.events ?? [])]) };
        sync.days[day] = log; output.days[day] = replayDay(log); continue;
      }
      if (same(a, b)) { conflicts.push(`days/${day}：统计基线不一致，不能可靠去重`); continue; }
    }
    output.days[day] = pick(`days/${day}`, a, b, bp?.days[day] ?? zeroDay());
    const selectedLog = same(output.days[day], a) ? al : bl;
    if (selectedLog) sync.days[day] = selectedLog;
  }
  for (const course of sorted([...Object.keys(lp.courseUnits), ...Object.keys(rp.courseUnits)])) {
    const units = new Map<string, Progress["courseUnits"][string][number]>();
    const indices = new Map<number, string>();
    for (const unit of [...(lp.courseUnits[course] ?? []), ...(rp.courseUnits[course] ?? [])]) {
      if ((units.has(unit.id) && !same(units.get(unit.id), unit)) || (indices.has(unit.progressIndex) && indices.get(unit.progressIndex) !== unit.id))
        conflicts.push(`courseUnits/${course}：字幕数字别名冲突，不能把不同句子的进度混用`);
      units.set(unit.id, unit); indices.set(unit.progressIndex, unit.id);
    }
    output.courseUnits[course] = [...units.values()].sort((a, b) => a.progressIndex - b.progressIndex);
  }
  output.dailyWordQueue = sorted([...lp.dailyWordQueue, ...rp.dailyWordQueue]).filter((id) => !output.cards[id] && !output.ngslKnown.includes(id) && !output.contextKnown.includes(id));
  const rounds = new Map<string, Progress["typing"][number]>();
  for (const round of [...lp.typing, ...rp.typing]) {
    const key = round.id ? `id:${round.id}` : `legacy:${canonical(round)}`;
    if (rounds.has(key) && !same(rounds.get(key), round)) conflicts.push(`typing/${key}：同一练习记录内容不同`);
    rounds.set(key, round);
  }
  output.typing = [...rounds.values()].sort((a, b) => a.at - b.at || canonical(a).localeCompare(canonical(b))).slice(-500);
  output.mistakes = sorted([...lp.mistakes, ...rp.mistakes]).sort((a, b) => (output.cards[b]?.last ?? 0) - (output.cards[a]?.last ?? 0) || a.localeCompare(b)).slice(0, 300);
  if (conflicts.length) throw new MergeConflict(sorted(conflicts));
  output.sync = sync;
  return { app: "word-atlas", version: 2, exported: [left.exported, right.exported].sort((a, b) => Date.parse(a) - Date.parse(b) || (a < b ? -1 : a > b ? 1 : 0)).at(-1)!,
    progress: output, settings: { ...sanitizeSettings(settings), onboarded: true } };
}
