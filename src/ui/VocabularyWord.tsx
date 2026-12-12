import type { ReactNode } from "react";
import { Volume2 } from "lucide-react";
import { useAtlas } from "../atlas/context";
import type { WordRef } from "../atlas/types";
import { play } from "../lib/audio";
import { useStore } from "../store/store";
import { Illustration } from "./Illustration";

export function VocabularyWord({ word, entry, grid, ipa, meaning, caption, onOpen, children }: {
  word: string;
  entry?: WordRef;
  grid: boolean;
  ipa?: string;
  meaning: string;
  caption?: ReactNode;
  onOpen: () => void;
  children?: ReactNode;
}) {
  const atlas = useAtlas();
  const accent = useStore((state) => state.settings.accent);
  return <>
    <button type="button" className="vocabulary-open" onClick={onOpen}>
      <Illustration className="vocabulary-art" src={entry ? atlas.img(entry, grid ? "full" : "thumb") : null} word={word} topic={entry?.topic} />
      <span className="vocabulary-name"><strong lang="en">{word}</strong>{caption != null && <small>{caption}</small>}</span>
      <span className="vocabulary-ipa ipa">{ipa ?? entry?.ipa}</span>
      <span className="vocabulary-meaning">{meaning}</span>
    </button>
    <div className="vocabulary-actions">
      <button type="button" className="icon-btn" aria-label={`朗读 ${word}`} title="朗读" onClick={() => void play(entry ? atlas.audio(entry, accent) : null, word, accent)}><Volume2 size={17} /></button>
      {children}
    </div>
  </>;
}
