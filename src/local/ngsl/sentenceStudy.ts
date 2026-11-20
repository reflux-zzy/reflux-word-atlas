import { escapeRegex, readingCue, type Vocabulary } from "./ethanVocabulary";
import { identifyCues, unitId } from "../courses/identity";
import { MERGE_LIMITS, type CourseCue } from "../courses/model";

export interface AudioRange { start: number; end: number }
export interface TimedCue extends CourseCue {}

interface SentenceGroup {
  title: string;
  breaks: readonly number[];
  vocabulary: readonly Vocabulary[];
}

export interface StudySentence extends TimedCue {
  cueIds?: string[];
  progressIndex?: number;
  group: string;
  vocabulary: Vocabulary[];
}

/** Preserve source subtitle boundaries by default. Optional merging is bounded. */
export function subtitleSentences(cues: readonly TimedCue[], groups: readonly SentenceGroup[], merge = false): StudySentence[] {
  const source = identifyCues(cues);
  return groups.flatMap(({ title, breaks, vocabulary }) => breaks.slice(0, -1).flatMap((start, part) => {
    const result: StudySentence[] = [];
    let pending: TimedCue | undefined;
    let count = 0;
    let cueIds: string[] = [];
    const flush = () => {
      if (!pending) return;
      const en = pending.en.trim();
      if (en) result.push({ ...pending, id: unitId(cueIds), cueIds: [...cueIds], en, group: title,
        vocabulary: vocabulary.filter((term) => new RegExp("\\b" + escapeRegex(term.text) + "\\b", "i").test(en)) });
      pending = undefined; count = 0; cueIds = [];
    };
    for (const cue of source.slice(start, breaks[part + 1])) {
      const combined = pending ? pending.en + " " + cue.en.trim() : "";
      if (merge && pending && count < MERGE_LIMITS.maxCues && !/[.!?]["'”’)]*$/.test(pending.en.trim()) &&
          cue.start >= pending.end && cue.start - pending.end <= MERGE_LIMITS.maxGap && cue.end - pending.start <= MERGE_LIMITS.maxSeconds &&
          (combined.match(/\S+/g)?.length ?? 0) <= MERGE_LIMITS.maxWords) {
        pending = { ...pending, en: combined, zh: [pending.zh, cue.zh].filter(Boolean).join(" "), end: cue.end };
        count++;
        cueIds.push(cue.id);
      } else {
        flush(); pending = { ...cue, en: cue.en.trim() }; count = 1; cueIds = [cue.id];
      }
    }
    flush(); return result;
  }));
}

// Legacy layout retained only for migrating existing sentence-indexed progress.
export function studySentences(
  cues: readonly TimedCue[],
  groups: readonly SentenceGroup[],
  formatCue = (cue: TimedCue, _index: number) => cue.en.trim(),
): StudySentence[] {
  const segmenter = new Intl.Segmenter("en", { granularity: "sentence" });
  return groups.flatMap(({ title, breaks, vocabulary }) =>
    breaks.slice(0, -1).flatMap((start, part) => {
      let paragraph = "";
      const offsets = cues.slice(start, breaks[part + 1]).map((cue, offset) => {
        if (paragraph) paragraph += " ";
        const from = paragraph.length;
        paragraph += formatCue(cue, start + offset);
        return { from, to: paragraph.length, cue };
      });
      const targets = vocabulary.map((term) => ({
        term,
        match: new RegExp("\\b" + escapeRegex(term.text) + "\\b", "i"),
      }));
      return Array.from(segmenter.segment(paragraph), ({ segment, index }) => {
        const en = segment.trim();
        const covered = offsets.filter(({ from, to }) => from < index + segment.trimEnd().length && to > index);
        if (!en || covered.length === 0) return [];
        return [{
          en,
          zh: covered.map(({ cue }) => cue.zh).filter(Boolean).join(" "),
          start: covered[0].cue.start,
          end: covered[covered.length - 1].cue.end,
          group: title,
          vocabulary: targets.filter(({ match }) => match.test(en)).map(({ term }) => term),
        }];
      }).flat();
    }),
  );
}

export const ethanSentences = (cues: readonly TimedCue[], groups: readonly SentenceGroup[]) =>
  studySentences(cues, groups, readingCue);
