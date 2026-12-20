import { resolveWord } from "../lib/wordLookup";
import { ChapterAudio } from "../ui/VoiceSettings";
import { ArrowUpRight, ChevronLeft } from "lucide-react";
import { useCallback, useState } from "react";
import { useAtlas } from "../atlas/context";
import { go } from "../lib/router";
import { stopAudio } from "../lib/audio";
import { materialTypes, termKey, type PreviewWord, type ReadingPreview } from "../features/reading/readingPreview";
import { ReadingText } from "../ui/ReadingText";
import { PreviewVocabulary } from "./PreviewVocabulary";
import { PassageList, PreviewDetails } from "./PreviewDetails";
export function PreviewChapter({
  chapter,
  index,
}: {
  chapter: ReadingPreview;
  index: ReadonlyMap<string, ReturnType<typeof useAtlas>["words"][number]>;
}) {
  const [review, setReview] = useState<{ words: PreviewWord[]; position: number }>();
  const [appreciation, setAppreciation] = useState(false);
  const [reading, setReading] = useState<{ focus?: number; sentence?: string }>();
  const close = useCallback(() => setReview(undefined), []);
  const start = (words: PreviewWord[], position = 0) => setReview({ words, position });
  const select = useCallback((position: number) => setReview((old) => old && { ...old, position }), []);

  return (
    <section className="page reading-preview">
      <button className="scene-word reading-back" onClick={() => go({ page: "reading-preview" })}>
        <ChevronLeft size={16} />
        阅读预习
      </button>
      <header className="reading-chapter">
        <p className="reading-kicker">
          {materialTypes[chapter.type]} · {chapter.unit}
        </p>
        <h1 className="display" lang="en">
          {chapter.work}
        </h1>
        {chapter.intro && <p>{chapter.intro}</p>}
        <div className="reading-source">
          {chapter.source.url ? (
            <a href={chapter.source.url} target="_blank" rel="noreferrer">
              {chapter.source.label}
              <ArrowUpRight size={16} />
            </a>
          ) : (
            <span>{chapter.source.label}</span>
          )}
          <small>{chapter.source.coverage}</small>
        </div>
      </header>
      {!!chapter.paragraphs?.length && (
        <div className="chips reading-toolbar" role="group" aria-label="预习内容">
          <button
            type="button"
            className={"chip-btn" + (!reading && !appreciation ? " is-on" : "")}
            aria-pressed={!reading && !appreciation}
            onClick={() => {
              stopAudio();
              setReading(undefined);
              setAppreciation(false);
            }}
          >
            词汇预习
          </button>
          <button
            type="button"
            className={"chip-btn" + (reading ? " is-on" : "")}
            aria-pressed={!!reading}
            onClick={() => {
              stopAudio();
              setAppreciation(false);
              setReading({});
            }}
          >
            阅读正文
          </button>
          {!!chapter.passages?.length && (
            <button
              type="button"
              className={"chip-btn" + (appreciation ? " is-on" : "")}
              aria-pressed={appreciation}
              onClick={() => {
                stopAudio();
                setReading(undefined);
                setAppreciation(true);
              }}
            >
              好句赏析
            </button>
          )}
        </div>
      )}
      {reading && chapter.paragraphs && (
        <section className="reading-body-panel">
          <h2>阅读正文</h2>
          <ChapterAudio paragraphs={chapter.paragraphs} audio={chapter.audio} />
          <ReadingText
            chapter={chapter}
            paragraphs={chapter.paragraphs}
            focus={reading.focus}
            sentence={reading.sentence}
            audio={chapter.audio}
            adjustable
          />
        </section>
      )}
      {appreciation && (
        <PassageList
          chapter={chapter}
          onRead={(focus, sentence) => {
            stopAudio();
            setAppreciation(false);
            setReading({ focus, sentence });
          }}
        />
      )}
      <div hidden={!!reading || appreciation}>
        <PreviewVocabulary chapter={chapter} index={index} start={start} />
      </div>
      {review && (
        <PreviewDetails
          words={review.words}
          selected={review.position}
          select={select}
          close={close}
          paragraphs={chapter.paragraphs}
          audio={chapter.audio}
          openReading={(focus, sentence) => {
            stopAudio();
            close();
            setReading({ focus, sentence });
          }}
          atlasId={resolveWord(termKey(review.words[review.position].term),index)?.id}
        />
      )}
    </section>
  );
}
