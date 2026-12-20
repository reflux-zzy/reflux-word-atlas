import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { AudioOccurrence, AudioSearchResult } from "../features/courses/audioLibrary";
import { play, stopAudio } from "../lib/audio";
import { REVEAL_KEYS, useRevealShortcut } from "../lib/revealShortcut";
import { useStore } from "../store/store";
import { Sheet } from "./Sheet";

export function AudioOccurrences({ word, extra }: { word: string; extra?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return <section className="block audio-occurrence-entry">
    <h3 className="eyebrow">真实语境</h3>
    <div className="reading-dictionaries">
      {extra}
      <button type="button" className="btn btn-ghost" onClick={() => { stopAudio(); setOpen(true); }}>在导入音频中听「{word}」</button>
    </div>
    <p className="ngsl-count">查找出现这个词的原句，连同前后文一起听。</p>
    {open && createPortal(<OccurrenceDialog word={word} onClose={() => setOpen(false)} />, document.body)}
  </section>;
}

function OccurrenceDialog({ word, onClose }: { word: string; onClose: () => void }) {
  const [data, setData] = useState<AudioSearchResult>();
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(false);
  const [showChinese, setChinese] = useState(false);
  const [playing, setPlaying] = useState<string>();
  const [message, setMessage] = useState("");
  const scope = useRef<HTMLDivElement>(null);
  const request = useRef<AbortController | null>(null);
  const playback = useRef<AbortController | null>(null);
  const accent = useStore((state) => state.settings.accent);
  const toggle = useCallback(() => setChinese((value) => !value), []);
  useRevealShortcut(scope, toggle);
  const load = useCallback(async (offset = 0) => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError(false);
    try {
      const query = new URLSearchParams({ word, offset: String(offset) });
      const response = await fetch(import.meta.env.BASE_URL + "local/audio-library/search?" + query, { signal: controller.signal });
      if (!response.ok) throw new Error("unavailable");
      const result: AudioSearchResult = await response.json();
      setData((previous) => offset && previous ? { ...result, matches: [...previous.matches, ...result.matches] } : result);
    } catch { if (!controller.signal.aborted) setError(true); }
    finally { if (!controller.signal.aborted) setLoading(false); }
  }, [word]);
  useEffect(() => {
    void load();
    return () => { request.current?.abort(); playback.current?.abort(); };
  }, [load]);
  const playMatch = async (item: AudioOccurrence, context: boolean) => {
    playback.current?.abort();
    const controller = new AbortController();
    playback.current = controller;
    const key = `${item.collection}:${item.track}:${item.sentenceIndex}:${context}`;
    const lines = context ? item.context : [item.sentence];
    setPlaying(key);
    setMessage("");
    const result = await play(import.meta.env.BASE_URL + item.audio, lines.map((line) => line.en).join(" "), accent, 1,
      () => setMessage("这段原声不可用，正在使用本地朗读"), controller.signal,
      { start: Math.max(0, lines[0].start - 0.12), end: lines.at(-1)!.end }, true, true);
    if (controller.signal.aborted) return;
    setPlaying(undefined);
    if (result === "failed" || result === "unsupported") setMessage("这段音频暂时无法播放，请检查本地资源。");
  };
  const highlight = (text: string) => text.split(/([a-z]+(?:['’][a-z]+)*)/gi).map((part, i) =>
    data?.variants.includes(part.toLowerCase()) ? <mark key={i}>{part}</mark> : part);
  return <Sheet open onClose={onClose} label={word + " · 导入音频中的语境"} className="audio-occurrences-sheet">
    <div ref={scope}>
      <p className="eyebrow">导入音频中的语境</p>
      <h2 className="display" lang="en">{word}</h2>
      <div className="audio-occurrences-toolbar">
        <span>{data ? `共 ${data.total} 句` : "正在查找…"}</span>
        <button type="button" className="chip-btn" aria-pressed={showChinese} onClick={toggle}>{showChinese ? "隐藏中文" : "显示中文"} <kbd>{REVEAL_KEYS}</kbd></button>
        {playing && <button type="button" className="chip-btn" onClick={() => { playback.current?.abort(); setPlaying(undefined); }}>停止播放</button>}
      </div>
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">暂时无法读取本地音频库。请使用本地启动方式打开。<button type="button" className="scene-word" onClick={() => void load(data?.matches.length ?? 0)}>重试</button></p>}
      {data?.total === 0 && <p>导入的音频中暂未找到这个词及其常见词形。</p>}
      <ol className="audio-occurrences-list">
        {data?.matches.map((item, index) => <li key={`${item.collection}:${item.track}:${item.sentenceIndex}`}>
          {item.collection !== data.matches[index - 1]?.collection && <h3>{item.collectionTitle}</h3>}
          <p className="eyebrow">{item.collectionTitle} · {item.collection === "ethan" ? `第 ${item.track} 集 · ` : ""}{item.trackTitle} · 第 {item.sentenceIndex + 1} 句</p>
          <p className="audio-occurrence-sentence" lang="en">{highlight(item.sentence.en)}</p>
          {showChinese && <p lang="zh-CN" className="ngsl-count">{item.sentence.zh || "此句暂无中文"}</p>}
          <div className="scene-listening-actions">
            <button type="button" className="btn btn-ghost" onClick={() => void playMatch(item, false)}>听本句</button>
            <button type="button" className="btn btn-ghost" onClick={() => void playMatch(item, true)}>听前后文</button>
          </div>
          <details><summary>查看前后文</summary>{item.context.map((line, i) => <div key={i} className={line.start === item.sentence.start ? "is-current" : ""}>
            <p lang="en">{highlight(line.en)}</p>{showChinese && line.zh && <p className="ngsl-count" lang="zh-CN">{line.zh}</p>}
          </div>)}</details>
        </li>)}
      </ol>
      {data && data.matches.length < data.total && <button className="btn btn-ghost" disabled={loading} onClick={() => void load(data.matches.length)}>{loading ? "正在加载…" : "加载更多"}</button>}
    </div>
  </Sheet>;
}
