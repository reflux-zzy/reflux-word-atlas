import type { Progress } from "../../store/store";
import type { StudySentence } from "../ngsl/sentenceStudy";

export function playingSentence(sentences: readonly StudySentence[], time: number): number {
  return sentences.findIndex((sentence) => time >= sentence.start && time < sentence.end);
}

/** Match source cues too, so regrouping subtitles does not strand a saved sentence. */
function matchingBookmarks(progress: Progress, courseId: string, sentence: StudySentence) {
  return (progress.courseBookmarks[courseId] ?? []).filter((id) => {
    if (id === sentence.id) return true;
    const unit = progress.courseUnits[courseId]?.find((unit) => unit.id === id);
    return unit?.cueIds.some((cueId) => sentence.cueIds?.includes(cueId));
  });
}

export function sentenceBookmarked(progress: Progress, courseId: string, sentence: StudySentence) {
  return matchingBookmarks(progress, courseId, sentence).length > 0;
}

export function toggleSentenceBookmark(progress: Progress, courseId: string, sentence: StudySentence): Progress {
  if (!sentence.id) return progress;
  const saved = progress.courseBookmarks[courseId] ?? [];
  const matches = matchingBookmarks(progress, courseId, sentence);
  const next = matches.length ? saved.filter((id) => !matches.includes(id)) : [...saved, sentence.id];
  const courseBookmarks = { ...progress.courseBookmarks };
  if (next.length) courseBookmarks[courseId] = next;
  else delete courseBookmarks[courseId];
  return { ...progress, courseBookmarks };
}
