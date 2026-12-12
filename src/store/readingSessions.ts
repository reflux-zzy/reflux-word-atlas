import { filterRemaining } from "./session";
import type { ActiveSession, Progress } from "./store";
import { needsPractice } from "./wordRegistry";

// Keep the visited prefix intact: answer history and drafts use step indices.
export function reconcile(s: ActiveSession | undefined, p: Progress) {
  if (!s || s.finished) return;
  return filterRemaining(s, step => {
    if (step.kind === "reading-card") return needsPractice(p, step.id) && (p.personal?.[step.id]?.card?.last ?? 0) < s.started;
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
