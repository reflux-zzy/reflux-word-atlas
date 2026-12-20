import { isMastered, review, Rating } from "./srs";
import type { ActiveSession, Progress, Step } from "./store";

export const knownWordIds = (p: Progress) => new Set([...p.ngslKnown, ...p.contextKnown]);
export const learnedWordIds = (p: Progress) => new Set([...Object.keys(p.cards), ...p.ngslKnown, ...p.contextKnown]);

export type WordStatus = "学习中" | "语境已会" | "已掌握";
const statusCache = new WeakMap<Progress, ReadonlyMap<string, WordStatus>>();

export function wordStatuses(p: Progress): ReadonlyMap<string, WordStatus> {
  const cached = statusCache.get(p);
  if (cached) return cached;
  const statuses = new Map<string, WordStatus>();
  for (const [id, card] of Object.entries(p.cards)) statuses.set(id, isMastered(card) ? "已掌握" : "学习中");
  for (const id of p.contextKnown) {
    if (statuses.get(id) !== "已掌握") statuses.set(id, "语境已会");
  }
  for (const id of p.ngslKnown) statuses.set(id, "已掌握");
  statusCache.set(p, statuses);
  return statuses;
}

export function wordStatus(p: Progress, id: string) {
  return wordStatuses(p).get(id) ?? null;
}

// Only trim unanswered steps. Answers and drafts are indexed by position.
export function filterRemaining(s: ActiveSession, keep: (step: Step) => boolean): ActiveSession | undefined {
  const boundary = s.furthestIndex ?? s.index;
  const steps = s.steps.filter((step, i) =>
    i < boundary || (i === boundary && s.pending) || s.answers?.[i] || s.graded[step.id] || keep(step)
  );
  if (steps.length === s.steps.length) return s;
  if (steps.length <= boundary) return;
  const retained = new Set(steps.slice(boundary).map(step => step.id));
  const counted = (id: string) => retained.has(id) || id in s.graded;
  return { ...s, steps, newIds: s.newIds.filter(counted), reviewIds: s.reviewIds.filter(counted),
    draft: steps[boundary] === s.steps[boundary] ? s.draft : undefined };
}

/** Removing a manual confirmation reveals the existing context/FSRS state (undo semantics). */
export function setManualKnown(p: Progress, ids: readonly string[], known: boolean): Progress {
  const picked = new Set(ids);
  const session = known && p.session && !p.session.finished && !p.session.readingUnit
    ? filterRemaining(p.session, step => !picked.has(step.id)) ?? null
    : p.session;
  return { ...p, session, ngslKnown: known ? [...new Set([...p.ngslKnown, ...ids])] : p.ngslKnown.filter((id) => !picked.has(id)) };
}

export function setContextKnown(p: Progress, ids: readonly string[], known: boolean): Progress {
  const picked = new Set(ids);
  return { ...p, contextKnown: known ? [...new Set([...p.contextKnown, ...ids])] : p.contextKnown.filter((id) => !picked.has(id)) };
}

/** A manual correction applies to the word everywhere, including daily selection. */
export function setWordStatus(p: Progress, id: string, status: "学习中" | "已掌握", now = Date.now(), retention = 0.9): Progress {
  if (wordStatus(p, id) === status) return p;
  const next = {
    ...p,
    contextKnown: p.contextKnown.filter((wordId) => wordId !== id),
    ngslKnown: p.ngslKnown.filter((wordId) => wordId !== id),
  };
  if (status === "已掌握") return { ...next, ngslKnown: [...next.ngslKnown, id] };
  return {
    ...next,
    cards: { ...p.cards, [id]: review(p.cards[id], Rating.Again, now, retention, true) },
    dailyWordQueue: p.dailyWordQueue.filter((wordId) => wordId !== id),
  };
}

export const statusFilters = ["全部", "未学", "学习中", "语境已会", "已掌握", "收藏"] as const;
export type StatusFilter = (typeof statusFilters)[number];

export function matchesStatus(filter: StatusFilter, id: string, statuses: ReadonlyMap<string, WordStatus>, saved: ReadonlySet<string>) {
  if (filter === "收藏") return saved.has(id);
  return filter === "全部" || filter === (statuses.get(id) ?? "未学");
}

export function learningWordIds(progress: Progress) {
  return new Set([...wordStatuses(progress)].filter(([, state]) => state === "学习中").map(([id]) => id));
}

export function masteredCount(progress: Progress) {
  let count = 0;
  for (const state of wordStatuses(progress).values()) if (state === "已掌握") count++;
  return count;
}
