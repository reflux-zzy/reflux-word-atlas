import { filterRemaining } from "./wordStatus";
import type { ActiveSession, Progress } from "./store";
import { canSelectForPractice, needsPractice } from "./wordRegistry";

// Keep the visited prefix intact: answer history and drafts use step indices.
export function reconcile(s: ActiveSession | undefined, p: Progress) {
  if (!s || s.finished) return;
  return filterRemaining(s, step => {
    if (step.kind === "reading-card") return (s.readingUnit?.startsWith("course-vocab/") ? canSelectForPractice(p, step.id) : needsPractice(p, step.id)) && (p.personal?.[step.id]?.card?.last ?? 0) < s.started;
    const card = p.cards[step.id];
    return (
      !p.ngslKnown.includes(step.id) &&
      !p.contextKnown.includes(step.id) &&
      !(card && (s.newIds.includes(step.id) || (card.last ?? 0) >= s.started))
    );
  });
}

export function enterReading(p: Progress, s: ActiveSession): Progress {
  const pausedReading = { ...p.pausedReading };
  delete pausedReading["unit:" + s.readingUnit];
  return { ...p, pausedDaily: p.session?.finished ? undefined : (p.session ?? undefined), pausedReading, session: s };
}

export function leaveReading(p: Progress): Progress {
  const s = p.session;
  if (!s?.readingUnit) return p;
  const pausedReading = { ...p.pausedReading };
  if (!s.finished) pausedReading["unit:" + s.readingUnit] = s;
  return { ...p, pausedDaily: undefined, pausedReading, session: reconcile(p.pausedDaily, p) ?? null };
}

/** Separate a whole library's vocabulary round from each episode's round. */
export function courseUnit(library: string | undefined, course: string) {
  return "course-vocab/" + encodeURIComponent(library || "ethan") + "/" + course;
}

export function reviewReturn(unit?: string): import("../lib/router").Route {
  const match = unit?.match(/^course-vocab\/([^/]+)\/(all|\d+)$/);
  if (match) {
    try {
      const library = decodeURIComponent(match[1]);
      return { page: "ethan-lesson", library: library === "ethan" ? undefined : library, vocabulary: match[2] };
    } catch { /* Handle malformed IDs as ordinary reading units. */ }
  }
  return unit ? { page: "reading-preview", unit } : { page: "today" };
}
