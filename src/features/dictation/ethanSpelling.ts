import { resolveWord } from "../../lib/wordLookup";
import type { WordRef } from "../../atlas/types";
import type { EthanCard } from "../courses/ethanVocabulary";
import type { StudySentence } from "../courses/sentenceStudy";
import { sentenceIndex } from "../courses/identity";

export type SpellingIssue = "wrong" | "peek" | "lookup" | "revised";
export type SpellingIssues = Record<number, SpellingIssue[]>;

export const sentenceReviewId = (episodeId: string, index: number) => `dictation-${episodeId}-${index}`;

// Older builds saved a separate key for every slot in the same sentence.
export function sentenceReviewKey(id: string) {
  return /^dictation-\d+-\d+(?=-\d+$|$)/.exec(id)?.[0];
}

export const normalizeSpelling = (text: string) =>
  text.trim().toLowerCase().replace(/[‘’]/g, "'").replace(/[‐‑]/g, "-").replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, "");

export function spellSlots(sentence: StudySentence, episodeId: string, index: number) {
  return Array.from(sentence.en.matchAll(/[a-z0-9]+(?:['’‐‑-][a-z0-9]+)*/gi), (match, slot) => {
    const text = match[0];
    return {
      text,
      start: match.index,
      key: normalizeSpelling(text),
      id: sentenceReviewId(episodeId, sentenceIndex(sentence, index)) + "-" + slot,
      prompt: sentence.en.slice(0, match.index) + "___" + sentence.en.slice(match.index + text.length),
    };
  });
}

export function spellingWord(
  key: string, words: ReadonlyMap<string, WordRef>, wordmap: Readonly<Record<string, string>>,
) {
  return resolveWord(key, words, wordmap);
}

export function addSpellingCards(
  cards: Map<string, EthanCard>, sentences: StudySentence[],
  words: ReadonlyMap<string, WordRef>, wordmap: Readonly<Record<string, string>>, episodeId: string,
) {
  sentences.forEach((sentence, index) => {
    const slots = spellSlots(sentence, episodeId, index);
    if (!slots.length) return;
    const id = sentenceReviewId(episodeId, sentenceIndex(sentence, index));
    cards.set(id, { id, text: sentence.en, sentence: sentence.en, prompt: sentence.group, meaning: "" });
    for (const slot of slots) {
      const word = spellingWord(slot.key, words, wordmap);
      cards.set(slot.id, {
        id: slot.id, text: slot.text, headword: word?.word.toLowerCase(),
        meaning: "", sentence: sentence.en, prompt: slot.prompt,
      });
    }
  });
}
