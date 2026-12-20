import { wordIndex } from "../store/wordRegistry";
import { ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";
import { useAtlas } from "../atlas/context";
import { href } from "../lib/router";
import { materialTypes, type ReadingPreview, type ReadingPreviewSummary } from "../features/reading/readingPreview";
import { PreviewChapter } from "./PreviewChapter";
import "./readingPreview.css";

const api = import.meta.env.BASE_URL + "local/";

export function ReadingPreviewPage({ unit }: { unit?: string }) {
  const atlas = useAtlas();
  const [loaded, setLoaded] = useState<{ unit?: string; chapter?: ReadingPreview; previews?: ReadingPreviewSummary[]; error?: string }>();
  const [type, setType] = useState<ReadingPreview["type"]>();
  const index = wordIndex(atlas.words);

  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      if (unit) {
        const response = await fetch(api + "reading-previews?" + new URLSearchParams({ id: unit }), { signal: controller.signal });
        if (response.ok) {
          const chapter: ReadingPreview = await response.json();
          if (chapter.id !== unit || !Array.isArray(chapter.words)) throw new Error();
          if (!controller.signal.aborted) setLoaded({ unit, chapter });
          return;
        }
        if (response.status !== 404) throw new Error();
      }
      const response = await fetch(api + "reading-previews?index=1", { signal: controller.signal });
      if (!response.ok) throw new Error();
      const previews: ReadingPreviewSummary[] = await response.json();
      if (!Array.isArray(previews)) throw new Error();
      if (!controller.signal.aborted) setLoaded({ unit, previews });
    };
    void load().catch(() => {
      if (!controller.signal.aborted) setLoaded({ unit, error: "无法读取阅读预习，请确认词光已从本机启动。" });
    });
    return () => controller.abort();
  }, [unit]);

  if (!loaded || loaded.unit !== unit) return <span className="spinner" role="status" aria-label="载入预习清单" />;
  if (loaded.error) return <section className="page reading-preview"><h1>阅读预习</h1><p>{loaded.error}</p></section>;
  if (loaded.chapter) return <PreviewChapter key={loaded.chapter.id} chapter={loaded.chapter} index={index} />;
  const previews = loaded.previews ?? [];
  const books = new Map<string, ReadingPreviewSummary[]>();
  for (const preview of previews) {
    if (type && type !== preview.type) continue;
    const key = preview.type + ":" + preview.work;
    const group = books.get(key) ?? [];
    group.push(preview);
    books.set(key, group);
  }

  return (
    <section className="page reading-preview">
      <h1>阅读预习</h1>
      {unit && <p>找不到这份预习清单。</p>}
      <div className="chips reading-toolbar" aria-label="材料类型">
        <button className={"chip-btn" + (!type ? " is-on" : "")} aria-pressed={!type} onClick={() => setType(undefined)}>全部</button>
        {Object.entries(materialTypes).map(([key, label]) => (
          <button key={key} className={"chip-btn" + (type === key ? " is-on" : "")} aria-pressed={type === key} onClick={() => setType(key as ReadingPreview["type"])}>{label}</button>
        ))}
      </div>
      {books.size === 0 && <p>{previews.length ? "这个分类还没有清单。" : "还没有预习清单。让 Agent 使用 word-atlas-preview 导入一份即可开始。"}</p>}
      {[...books].map(([key, group]) => (
        <section key={key} className="reading-work">
          <span className="reading-kicker">{materialTypes[group[0].type]}</span>
          <h2 lang="en">{group[0].work}</h2>
          <ul>{group.sort((a, b) => a.unit.localeCompare(b.unit, "zh", { numeric: true })).map((preview) => (
            <li key={preview.id}><a href={href({ page: "reading-preview", unit: preview.id })}><strong>{preview.unit}</strong><span>{preview.wordCount} 个词</span><ChevronRight size={18} /></a></li>
          ))}</ul>
        </section>
      ))}
    </section>
  );
}
