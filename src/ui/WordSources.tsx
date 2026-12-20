import { useMemo, useState } from "react";
import { useAtlas } from "../atlas/context";
import { useStore, type Progress } from "../store/store";
import { vocabularyItems, type VocabularyItem } from "../features/vocabulary/vocabulary";
import { wordIndex, resolveWordId } from "../store/wordRegistry";
import { useAudioCollections } from "../features/courses/useAudioCollections";
import { audioLibraryTrackPath } from "../features/courses/audioLibrary";
import { previewAudioUrl } from "../features/reading/readingPreview";
import { Speak } from "./Speak";
import { SentenceText } from "./SentenceText";

const cache = new WeakMap<object, Map<string, VocabularyItem[]>>();
export function useSources() {
  const atlas = useAtlas();
  const records = useStore((s) => s.progress.studyRecords);
  return useMemo(() => {
    if (records && cache.has(records)) return cache.get(records)!;
    const index = wordIndex(atlas.words);
    const groups = new Map<string, VocabularyItem[]>();
    for (const item of vocabularyItems(records ?? {})) {
      const id = item.wordId && atlas.byId.has(item.wordId) ? item.wordId : resolveWordId(index, item.word);
      const values = groups.get(id) ?? [];
      values.push({ ...item, wordId: atlas.byId.has(id) ? id : undefined });
      groups.set(id, values);
    }
    if (records) cache.set(records, groups);
    return groups;
  }, [records, atlas]);
}

export function WordSources({ id }: { id: string }) {
  const groups = useSources();
  const items = groups.get(id) ?? [];
  const rows = useStore((s) => s.progress.readingSources);
  const reading = Object.values(rows ?? {}).filter((row) => row.id === id);
  const [open, setOpen] = useState(false);
  const count = items.length + reading.length;
  if (!count) return null;
  return (
    <details className="word-sources" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>学习来源 · {count}</summary>
      {open && <Sources items={items} reading={reading} />}
    </details>
  );
}
function Sources({ items, reading }: { items: VocabularyItem[]; reading: NonNullable<Progress["readingSources"]>[string][] }) {
  const collections = useAudioCollections();
  return (
    <>
      {items.map((item) => {
        const collection = collections.find((c) => c.tracks.some((t) => String(t.studyId) === item.course));
        const track = collection?.tracks.find((t) => String(t.studyId) === item.course);
        return (
          <div key={item.course + ":" + item.index + item.word}>
            <small>
              {collection?.title} · {track?.title ?? "课程 " + item.course} · 第 {item.index + 1} 句 ·{" "}
              {Math.floor(item.start / 60)}:{String(Math.floor(item.start % 60)).padStart(2, "0")}
            </small>
            {track && collection && (
              <Speak
                url={import.meta.env.BASE_URL + audioLibraryTrackPath("media", collection.id, track.id)}
                range={{ start: item.start, end: item.end }}
                text={item.sentence}
                label="原声"
                size="sm"
              />
            )}
            <p lang="en">
              <SentenceText text={item.sentence} />
            </p>
          </div>
        );
      })}
      {reading.map((row, i) => (
        <div key={i}>
          <a href={"#/reading-preview?unit=" + encodeURIComponent(row.unit)}>{row.unit}</a>
          {row.audio && (
            <Speak
              url={previewAudioUrl(row.audio)}
              range={row.audio}
              text={row.audio.paragraphText ?? row.sentence}
              label="原声"
              size="sm"
            />
          )}
          <p lang="en">
            <SentenceText text={row.sentence} />
          </p>
        </div>
      ))}
    </>
  );
}
