import { stopAudio } from "../lib/audio";
import { Fragment } from "react";
import { useAtlas } from "../atlas/context";
import type { Atlas } from "../atlas/types";
import { normalize, splitHighlight } from "../lib/text";
import { resolveWord } from "../lib/wordLookup";

const indices = new WeakMap<Atlas, Map<string, string>>();
function wordIndex(atlas: Atlas) {
  let index = indices.get(atlas);
  if (!index) { index = new Map(atlas.words.map((word) => [normalize(word.word), word.id])); indices.set(atlas, index); }
  return index;
}

export function LookupText({ text, highlight, wordmap, onLookup, onUnknown, learningIds }: {
  text: string;
  highlight?: string;
  wordmap?: Readonly<Record<string, string>>;
  onLookup: (id: string) => void;
  onUnknown?: (word: string) => void;
  learningIds?: ReadonlySet<string>;
}) {
  const words = wordIndex(useAtlas());
  const render = (part: string) => part.split(/([a-z]+(?:['’][a-z]+)*)/gi).map((token, index) => {
    if (index % 2 === 0) return token;
    const key = normalize(token);
    const id = resolveWord(key, words, wordmap);
    if (!id && !onUnknown) return token;
    const learning = !!id && learningIds?.has(id);
    return <span key={index} className={"lookup-token" + (learning ? " reading-learning-word" : "")}
      title={learning ? "学习中 · 点击查词" : undefined} onClick={(event) => {
      if (!window.getSelection()?.isCollapsed) return;
      event.stopPropagation();
      stopAudio();
      event.preventDefault();
      window.getSelection()?.removeAllRanges();
      if (id) onLookup(id);
      else onUnknown?.(wordmap?.[key] ?? key);
    }}>{token}</span>;
  });
  const parts = highlight ? splitHighlight(text, highlight) : null;
  return parts ? <Fragment>{render(parts[0])}<mark>{render(parts[1])}</mark>{render(parts[2])}</Fragment> : <>{render(text)}</>;
}
