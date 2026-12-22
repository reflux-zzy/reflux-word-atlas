import { resolveWord } from "../lib/wordLookup";
import type { WordRef } from "../atlas/types";
import type { Progress } from "./store";
import { wordStatus } from "./wordStatus";
import { termKey } from "../features/reading/readingPreview";

export const personalId = (term: string) => "personal:" + termKey(term);

export function previewStatus(p:Progress,id:string) {
  return wordStatus(p,id) ?? (p.personal?.[id]?.paused ? "已暂停" :
    p.personal?.[id] || p.dailyWordQueue.includes(id) ? "已收录" : null);
}

export function canSelectForPractice(p: Progress, id: string) {
  const status = wordStatus(p, id);
  if (status === "已掌握" || status === "语境已会") return false;
  return !p.personal?.[id]?.paused;
}

export function needsPractice(p: Progress, id: string, now = Date.now()) {
  if (!canSelectForPractice(p,id)) return false;
  const status = wordStatus(p,id);
  if (id.startsWith("personal:")) return (p.personal?.[id]?.card?.due ?? 0) <= now;

  return !status || (status === "学习中" && p.cards[id]?.due <= now);
}

// Exact normalized match only. Keep homographs in atlas order, without merging their histories.
const indexes = new WeakMap<readonly WordRef[], ReadonlyMap<string, WordRef>>();
export function wordIndex(words: readonly WordRef[]) {
  const previous = indexes.get(words);
  if (previous) return previous;
  const index = new Map<string, WordRef>();
  for (const word of words) {
    const key = termKey(word.word);
    if (!index.has(key)) index.set(key, word);
  }
  indexes.set(words, index);
  return index;
}

export function resolveWordId(index: ReadonlyMap<string, Pick<WordRef, "id">>, term: string) {
  return resolveWord(termKey(term),index)?.id ?? personalId(term);
}
