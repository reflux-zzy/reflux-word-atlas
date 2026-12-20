import { reconcile } from "./readingSessions";
import { SENTENCE_REPLAY_LIMIT } from "../features/courses/sentenceReviewState";
import { setContextKnown, setWordStatus } from "./wordStatus";
import { store, type Progress } from "./store";

// A hint affects its word, whereas revealing the whole sentence affects every slot.
export function independentWords(ids: (string | undefined)[], issues: Record<number, readonly string[]>, exposed: boolean) {
  if (exposed) return [];
  const blocked = new Set(ids.filter((_, index) => issues[index]?.length));
  return [...new Set(ids.filter((id): id is string => !!id && !blocked.has(id)))];
}

export type LearningEvent =
  | { type: "independent-words"; wordIds: string[] }
  | { type: "sentence-completed"; clean: boolean; wordIds: string[] }
  | { type: "word-help"; wordId?: string; sentenceId?: string }
  | { type: "word-missed"; wordId?: string; sentenceId?: string }
  | { type: "sentence-replayed"; sentenceId: string; count: number; queued: boolean };

/** Pure learning policy; scheduling a sentence remains owned by its lesson. */
export function applyLearningEvent(progress: Progress, event: LearningEvent) {
  let next = progress;
  let reviewId: string | undefined;
  switch (event.type) {
    case "independent-words":
    case "sentence-completed":
      if (event.type === "independent-words" || event.clean) {
        // A sentence pass must not prematurely graduate a word already in FSRS.
        const picked = event.wordIds.filter((id) => !Object.hasOwn(progress.cards, id) && !progress.dailyWordQueue.includes(id) && !progress.personal?.[id] && !progress.ngslKnown.includes(id) && !progress.contextKnown.includes(id));
        if (picked.length) {
          next = setContextKnown(progress, picked, true);
          if (progress.session && !progress.session.finished && !progress.session.readingUnit) {
            next = { ...next, session: reconcile(progress.session, next) ?? null };
          }
        }
      }
      break;
    case "word-help":
    case "word-missed":
      reviewId = event.sentenceId;
      if (event.wordId) next = setWordStatus(progress, event.wordId, "学习中");
      break;
    case "sentence-replayed":
      if (!event.queued && event.count === SENTENCE_REPLAY_LIMIT) reviewId = event.sentenceId;
      break;
  }
  return { progress: next, reviewId };
}

export function reportLearningEvent(event: LearningEvent, remember?: (id: string) => void) {
  const result = applyLearningEvent(store.get().progress, event);
  if (result.progress !== store.get().progress) store.progress(() => result.progress);
  if (result.reviewId) remember?.(result.reviewId);
  return !!result.reviewId;
}

/** Manual course review enrollment is also an explicit request to learn a matched word. */
export function toggleCourseReview(progress: Progress, reviewId: string, wordId?: string) {
  const added = !Object.hasOwn(progress.ethanCards, reviewId);
  const next = added && wordId ? setWordStatus(progress, wordId, "学习中") : progress;
  const ethanCards = { ...next.ethanCards };
  if (added) ethanCards[reviewId] = null;
  else delete ethanCards[reviewId];
  return { added, progress: { ...next, ethanCards } };
}

/** Backfill old word enrollments only; never regrade existing cards or undo manual mastery. */
export function backfillCourseWords(progress: Progress, wordIds: readonly string[]) {
  return [...new Set(wordIds)].reduce((next, id) =>
    Object.hasOwn(next.cards, id) || next.ngslKnown.includes(id) || next.contextKnown.includes(id)
      ? next : setWordStatus(next, id, "学习中"), progress);
}
