import { resolveWord } from "../../lib/wordLookup";
import { sentenceIndex } from "../courses/identity";
import type { WordRef } from "../../atlas/types";
import { escapeRegex, type EthanCard, type Passage } from "./ethanVocabulary";
import type { StudySentence, TimedCue } from "./sentenceStudy";

function endsSentence(cue: TimedCue, next?: TimedCue) {
  return /[.!?]["'”’)]*$/.test(cue.en.trim()) || !next ||
    (!/[,;:–—]$/.test(cue.en.trim()) && /^(?:I[ '’]|You |We |They |He |She |It[ '’]|The |This |That |There |Now |Then |My )/.test(next.en.trim()));
}

export function formatImportedCue(cue: TimedCue, next?: TimedCue) {
  const text = cue.en.trim();
  return text && endsSentence(cue, next) && !/[.!?]["'”’)]*$/.test(text) ? text + "." : text;
}

export function importedPassages(cues: TimedCue[]): Passage[] {
  const sections: Passage[] = [];
  let start = 0;
  for (let i = 0; i < cues.length; i++) {
    const length = i + 1 - start;
    if (i + 1 === cues.length || (length >= 32 && (endsSentence(cues[i], cues[i + 1]) || length >= 48))) {
      sections.push({ title: "第 " + (sections.length + 1) + " 段", breaks: [start, i + 1], vocabulary: [] });
      start = i + 1;
    }
  }
  return sections;
}

const COMMON_WORDS = new Set("the a an and or of to in my i me it is its they them their she he we us our his her your you with for so that this as be am are was were have has had will would can could on at but from".split(" "));

export function linkedWords(
  sentence: StudySentence, byWord: ReadonlyMap<string, WordRef>,
  wordmap: Readonly<Record<string, string>>, atlasId: string, episodeId: string, index: number,
) {
  const token = /[a-z]+(?:['’][a-z]+)*/g;
  const linked = new Set(sentence.vocabulary.flatMap(({ text }) => text.toLowerCase().match(token) ?? []));
  const matched = new Map<string, { id: string; text: string; word?: WordRef; headword: string; meaning: string; reviewId: string }>();
  for (const text of sentence.en.toLowerCase().match(token) ?? []) {
    if (text.length <= 2 || COMMON_WORDS.has(text) || linked.has(text)) continue;
    const word = resolveWord(text, byWord, wordmap);
    const lookup = word?.word.toLowerCase() ?? wordmap[text] ?? text;
    const id = word ? "atlas:" + atlasId + ":" + word.id : "text:" + lookup;
    if (matched.has(id)) continue;
    matched.set(id, {
      id, text, word, headword: lookup, meaning: "", reviewId: ["episode", episodeId, index, text.replace(/['’]/g, "-")].join("-"),
    });
  }
  return [...matched.values()];
}

export function importedReviewCards(
  sentences: StudySentence[], atlas: { id: string; words: WordRef[] },
  wordmap: Readonly<Record<string, string>>, episodeId: string,
) {
  const byWord = new Map(atlas.words.map((word) => [word.word.toLowerCase(), word]));
  const cards = new Map<string, EthanCard>();
  sentences.forEach((sentence, index) => {
    for (const { text, headword, reviewId } of linkedWords(sentence, byWord, wordmap, atlas.id, episodeId, sentenceIndex(sentence, index))) {
      const pattern = new RegExp("\\b" + escapeRegex(text) + "\\b", "gi");
      cards.set(reviewId, {
        id: reviewId, text, headword, meaning: "",
        sentence: sentence.en, prompt: sentence.en.replace(pattern, "___"),
      });
    }
  });
  return cards;
}
