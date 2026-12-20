import { WordCardExtras } from "../ui/WordCardExtras";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useAtlas, useEntry } from "../atlas/context";
import { stopAudio } from "../lib/audio";
import { useEntryAutoplay } from "../lib/useEntryAutoplay";
import {
  previewOccurrenceClip,
  previewAudioUrl,
  type PreviewAudioTrack,
  type PreviewWord,
  type ReadingPreview,
} from "../features/reading/readingPreview";
import { LocalDictionary } from "../features/dictionary/LocalDictionary";
import { useStore } from "../store/store";
import { EntryView } from "../ui/EntryView";
import { Sheet } from "../ui/Sheet";
import { Speak } from "../ui/Speak";
import { ReadingText } from "../ui/ReadingText";
import { PreviewOriginalSentence } from "../ui/PreviewOriginalSentence";

export function PassageList({
  chapter,
  onRead,
}: {
  chapter: ReadingPreview;
  onRead: (paragraph: number, sentence: string) => void;
}) {
  const accent = useStore((state) => state.settings.accent);
  return (
    <section className="reading-body-panel">
      <h2>好句赏析</h2>
      <ol className="reading-passages">
        {chapter.passages?.map(({ occurrence, translation, explanation }, index) => (
          <li key={index}>
            <PreviewOriginalSentence
              sentence={occurrence.sentence}
              accent={accent}
              clip={previewOccurrenceClip(chapter.audio, chapter.paragraphs, occurrence)}
              contextAction={
                <button type="button" className="scene-word" onClick={() => onRead(occurrence.paragraph, occurrence.sentence)}>
                  在正文中查看
                </button>
              }
            />
            {translation && <p lang="zh">{translation}</p>}
            <p lang="zh">{explanation}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function PreviewDetails({
  words,
  selected,
  select,
  close,
  atlasId,
  paragraphs,
  audio,
  openReading,
}: {
  words: PreviewWord[];
  selected: number;
  select: (next: number) => void;
  close: () => void;
  atlasId?: string;
  paragraphs?: string[];
  audio?: PreviewAudioTrack;
  openReading: (focus: number, sentence: string) => void;
}) {
  const word = words[selected];
  const atlas = useAtlas();
  const accent = useStore((state) => state.settings.accent);
  const { entry, error } = useEntry(atlasId ?? null);
  const clip = previewOccurrenceClip(audio, paragraphs, word.occurrence);
  const clipUrl = clip ? previewAudioUrl(clip) : undefined;
  useEntryAutoplay(
    atlasId ?? null,
    ".reading-detail",
    word.term,
    word.occurrence?.sentence,
    clip && clipUrl && !clip.paragraphText ? { ...clip, url: clipUrl } : undefined,
  );
  const [nearby, setNearby] = useState<string>();
  const closeNearby = useCallback(() => {
    stopAudio();
    setNearby(undefined);
  }, []);
  const [nestedWord, setNestedWord] = useState<string>();
  const clearNested = useCallback(() => setNestedWord(undefined), []);
  const body = useRef<HTMLDivElement>(null);
  const gesture = useRef<{ id: number; x: number; y: number } | null>(null);
  const move = useCallback(
    (delta: number) => {
      const next = selected + delta;
      if (next >= 0 && next < words.length) select(next);
    },
    [words.length, selected, select],
  );

  useEffect(() => {
    body.current?.scrollTo(0, 0);
  }, [selected]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const top = Array.from(document.querySelectorAll('.sheet[aria-modal="true"]')).at(-1);
      if (
        !top?.classList.contains("reading-detail") ||
        (event.target as HTMLElement | null)?.closest("input, textarea, [contenteditable]")
      )
        return;
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        move(event.key === "ArrowLeft" ? -1 : 1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [move]);

  const occurrence = word.occurrence;
  const canRead = !!(occurrence && paragraphs?.[occurrence.paragraph]);
  const openNearby = () => {
    stopAudio();
    setNearby(word.term);
  };
  const nearbyButton = canRead ? (
    <button type="button" className="btn btn-ghost" onClick={openNearby}>
      查看附近原文
    </button>
  ) : undefined;
  const context = (
    <section className="reading-context">
      <p className="reading-kicker">本章用法</p>
      <p className="reading-meaning">{word.meaning}</p>
      {word.hint && <p>{word.hint}</p>}
      {occurrence ? (
        <PreviewOriginalSentence sentence={occurrence.sentence} clip={clip} accent={accent} contextAction={nearbyButton} />
      ) : (
        word.location && (
          <details>
            <summary>在材料中的位置</summary>
            <p>{word.location}</p>
          </details>
        )
      )}
      {!entry && (
        <div className="reading-dictionaries">
          <WordCardExtras mode="dictionary" term={word.term} />
        </div>
      )}
    </section>
  );

  const nearbyStart = occurrence ? Math.max(0, occurrence.paragraph - 1) : 0;
  return createPortal(
    <>
      <Sheet open onClose={close} label={word.term + " 词条"} wide={!!atlasId} className="reading-detail">
        <nav className="sheet-nav" aria-label="切换本章词条">
          <button className="icon-btn" onClick={() => move(-1)} disabled={selected === 0} aria-label="上一个">
            <ChevronLeft size={20} />
          </button>
          <span aria-live="polite">
            {selected + 1} / {words.length}
          </span>
          <button className="icon-btn" onClick={() => move(1)} disabled={selected === words.length - 1} aria-label="下一个">
            <ChevronRight size={20} />
          </button>
        </nav>
        <div
          ref={body}
          className="reading-detail-body"
          tabIndex={0}
          onPointerDown={(event) => {
            if (!event.isPrimary || event.button !== 0 || (event.target as HTMLElement).closest("button, a, summary")) return;
            gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
            if (event.pointerType !== "mouse") event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerCancel={() => {
            gesture.current = null;
          }}
          onPointerUp={(event) => {
            const start = gesture.current;
            gesture.current = null;
            if (!start || start.id !== event.pointerId) return;
            if (event.pointerType === "mouse" && window.getSelection()?.type === "Range") return;
            const dx = event.clientX - start.x;
            const dy = event.clientY - start.y;
            if (Math.abs(dx) >= 45 && Math.abs(dx) > Math.abs(dy) * 1.4) move(dx < 0 ? 1 : -1);
          }}
        >
          {entry ? (
            <EntryView
              key={entry.id}
              entry={entry}
              context={context}
              extraOccurrences={nearbyButton}
              onLookupWord={(id) => {
                const target = atlas.byId.get(id);
                if (target) setNestedWord(target.word);
              }}
            />
          ) : (
            <>
              <h2 className="headword" lang="en">
                {word.term}
              </h2>
              <div className="reading-pronunciation">
                <Speak url={null} text={word.term} accent={accent} size="sm" />
                {word.ipa && <span className="ipa">{word.ipa}</span>}
              </div>
              {context}
              {atlasId && !error && <span className="spinner" />}
              {error && <p className="sheet-error">{error}</p>}
              {word.dictionary && <p className="ngsl-count">词典来源 · {word.dictionary}</p>}
            </>
          )}
          {nestedWord && <LocalDictionary key={nestedWord} word={nestedWord} auto onClose={clearNested} />}
        </div>
      </Sheet>
      {nearby === word.term && occurrence && canRead && paragraphs && (
        <Sheet open onClose={closeNearby} label="附近原文" className="reading-nearby">
          <h2>附近原文</h2>
          <ReadingText
            paragraphs={paragraphs.slice(nearbyStart, occurrence.paragraph + 2)}
            focus={occurrence.paragraph - nearbyStart}
            sentence={occurrence.sentence}
            audio={audio}
            offset={nearbyStart}
          />
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              closeNearby();
              openReading(occurrence.paragraph, occurrence.sentence);
            }}
          >
            在正文中打开
          </button>
        </Sheet>
      )}
    </>,
    document.body,
  );
}
