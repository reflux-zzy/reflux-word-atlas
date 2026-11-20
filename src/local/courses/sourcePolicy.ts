import type { CourseLesson } from "./model";
import { episodeCards, passages } from "../ngsl/ethanVocabulary";
import { importedPassages, formatImportedCue } from "../ngsl/ethanLibrary";
import {
  ethanSentences,
  studySentences,
  subtitleSentences,
} from "../ngsl/sentenceStudy";

/** The only policy boundary that knows Ethan's first-episode editorial content. */
export function coursePolicy(
  collection: string,
  track: string,
  lesson: CourseLesson,
) {
  const first = collection === "ethan" && track === "1";
  const groups = first ? passages : importedPassages(lesson.lines);
  const sentences = subtitleSentences(
    lesson.lines,
    groups,
    collection !== "ethan" && lesson.mergeSubtitles === true,
  );
  return {
    groups,
    sentences,
    valid: !first || lesson.lines.length === passages.at(-1)?.breaks.at(-1),
    linkedReviewBeforeCompletion: !first,
    legacy: () =>
      lesson.layoutVersion === 2
        ? sentences
        : first
          ? ethanSentences(lesson.lines, groups)
          : studySentences(lesson.lines, groups, (cue, index) =>
              formatImportedCue(cue, lesson.lines[index + 1]),
            ),
    extraCards: () => (first ? episodeCards(lesson.lines) : []),
  };
}
