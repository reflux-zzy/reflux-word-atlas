import { openWord } from "../lib/router";
import { useContext, useState, Fragment } from "react";
import { AtlasContext } from "../atlas/context";
import { localReader } from "../lib/kokoro";
import { LocalDictionary } from "../features/dictionary/LocalDictionary";
import { LookupText } from "./LookupText";
import { Speak } from "./Speak";
import { previewAudioUrl, type PreviewAudioClip } from "../features/reading/readingPreview";

const segmenter = new Intl.Segmenter("en", { granularity: "sentence" });
export function sentences(text: string) {
  const results: string[] = [];
  for (const { segment } of segmenter.segment(text)) {
    const last = results.at(-1);
    if (last && /\b(?:Mr|Mrs|Ms|Dr|Prof|St|Jr|Sr)\.\s*$/i.test(last)) results[results.length - 1] += segment;
    else results.push(segment);
  }
  return results;
}

export function SentenceText({
  text,
  highlight,
  clip,
  number,
  learningIds,
  showAudio = true,
}: {
  text: string;
  highlight?: string;
  clip?: PreviewAudioClip;
  number?: number;
  showAudio?: boolean;
  learningIds?:ReadonlySet<string>;
}) {
  const atlas = useContext(AtlasContext);
  const [lookup, setLookup] = useState<string>();
  const parts = number === undefined ? sentences(text) : [text];
  const start = highlight ? text.indexOf(highlight) : -1;
  const end = start + (highlight?.length ?? 0);
  let position = 0;
  const words = (part: string) =>
    atlas ? (
      <LookupText
        text={part} learningIds={learningIds}
        onLookup={(id) => {
          if (document.querySelector('[role="dialog"]')) setLookup(atlas.byId.get(id)?.word);
          else openWord(id);
        }}
        onUnknown={setLookup}
      />
    ) : (
      part
    );
  return (
    <>
      {parts.map((part, i) => {
        const offset = position;
        position += part.length;
        const a = Math.max(0, start - offset),
          b = Math.min(part.length, end - offset);
        const recording = parts.length === 1 ? clip : undefined;
        const label = (recording ? "原声" : "AI") + (number ? " 第 " + number + " 段" : " 第 " + (i+1) + " 句");
        return (
          <Fragment key={i}>
            <span className="sentence-unit">
              {start >= 0 && a < b ? (
                <>
                  {words(part.slice(0, a))}
                  <mark>{words(part.slice(a, b))}</mark>
                  {words(part.slice(b).trimEnd())}
                </>
              ) : (
                words(part.trimEnd())
              )}
              {showAudio && (recording || localReader()) && (
                <Speak
                  className={number ? "reading-paragraph-speak" : "inline-voice"}
                  size="sm"
                  url={recording ? previewAudioUrl(recording) : null}
                  range={recording}
                  text={part.trim()}
                  label={label}
                />
              )}
            </span>
            {part.match(/\s+$/)?.[0]}
          </Fragment>
        );
      })}
      {lookup && <LocalDictionary key={lookup} auto word={lookup} onClose={() => setLookup(undefined)} />}
    </>
  );
}
