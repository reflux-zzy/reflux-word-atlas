import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { go } from "../lib/router";
import { Sheet } from "./Sheet";
import { IMPORT_LIMITS, MERGE_LIMITS } from "../local/courses/model";

interface Pair { name: string; audio: File; subtitle: File }
export function pairAudioFiles(files: File[]): Pair[] {
  const stem = (name: string) => name.replace(/\.[^.]+$/, "").toLowerCase();
  const audio = files.filter((file) => IMPORT_LIMITS.audioExtensions.includes(file.name.split(".").at(-1)!.toLowerCase()));
  if (!audio.length || audio.length > IMPORT_LIMITS.maxTracks) throw new Error(`请选择 1–${IMPORT_LIMITS.maxTracks} 段音频及对应字幕`);
  const used = new Set<string>();
  return audio.sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true })).map((file) => {
    if (used.has(stem(file.name))) throw new Error(`有重名音轨：${file.name}`);
    used.add(stem(file.name));
    const subtitles = files.filter((candidate) => /\.(srt|json)$/i.test(candidate.name) && stem(candidate.name) === stem(file.name));
    if (subtitles.length !== 1) throw new Error(`${file.name} 需要且只能对应一份同名 SRT 或 JSON 字幕`);
    if (file.size > IMPORT_LIMITS.maxFile || !file.size) throw new Error(`${file.name} 需要小于 200 MiB 且不能为空`);
    return { name: file.name.replace(/\.[^.]+$/, ""), audio: file, subtitle: subtitles[0] };
  });
}

export function ImportAudio() {
  const [open, setOpen] = useState(false);
  return <><button type="button" className="chip-btn" onClick={() => setOpen(true)}>＋ 导入音频</button>
    {open && createPortal(<ImportDialog onClose={() => setOpen(false)} />, document.body)}</>;
}
function ImportDialog({ onClose }: { onClose: () => void }) {
  const [title, setTitle] = useState("");
  const [pairs, setPairs] = useState<Pair[]>([]);
  const [error, setError] = useState("");
  const [progress, setProgress] = useState("");
  const [busy, setBusy] = useState(false);
  const [mergeSubtitles, setMergeSubtitles] = useState(false);
  const task = useRef<AbortController | null>(null);
  const session = useRef<string | undefined>(undefined);
  const base = import.meta.env.BASE_URL + "local/audio-library/import";
  useEffect(() => () => { task.current?.abort(); if (session.current) void fetch(`${base}/${session.current}`, { method: "DELETE" }).catch(() => {}); }, [base]);
  async function submit() {
    const controller = new AbortController(); task.current = controller;
    setBusy(true); setError("");
    const request = async (url: string, options: RequestInit) => {
      const response = await fetch(url, { ...options, signal: controller.signal });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "导入失败");
      return result;
    };
    try {
      setProgress("正在检查字幕…");
      const tracks = await Promise.all(pairs.map(async (pair) => ({ name: pair.name,
        size: pair.audio.size, extension: pair.audio.name.split(".").at(-1)!.toLowerCase(),
        subtitle: await pair.subtitle.text(), format: pair.subtitle.name.split(".").at(-1)!.toLowerCase(),
      })));
      const created = await request(base + "/start", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title, tracks, mergeSubtitles }) });
      session.current = created.id;
      for (const [index, pair] of pairs.entries()) {
        setProgress(`正在导入 ${index + 1} / ${pairs.length}：${pair.name}`);
        await request(`${base}/${created.id}/${index}`, { method: "PUT", body: pair.audio });
      }
      setProgress("正在生成课程…");
      const result = await request(`${base}/${created.id}/commit`, { method: "POST" });
      session.current = undefined;
      window.dispatchEvent(new Event("audio-library-updated"));
      go({ page: "ethan-lesson", library: result.id });
      onClose();
    } catch (error) {
      if (!controller.signal.aborted) setError(error instanceof Error ? error.message : "导入失败");
      if (session.current) { void fetch(`${base}/${session.current}`, { method: "DELETE" }).catch(() => {}); session.current = undefined; }
    } finally { setBusy(false); }
  }
  return <Sheet open onClose={onClose} label="导入音频课程">
    <h2>导入音频课程</h2>
    <p className="ngsl-count">最简单的方式：选择多段音频和同名字幕，例如 01.mp3 + 01.srt、02.mp3 + 02.srt。按文件名数字顺序生成课程。</p>
    <p className="ngsl-count">支持 MP3 / WAV / M4A / OGG，字幕支持 UTF-8 SRT 或 JSON。字幕必须包含英文和时间轴；中文可选。暂不支持自动转录、翻译或 ZIP。每次最多 50 段、合计 1 GiB，单段最多 200 MiB。</p>
    <form className="audio-import-form" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
      <label>课程名称<input required maxLength={80} value={title} onChange={(event) => setTitle(event.target.value)} disabled={busy} placeholder="例如：我的播客课程" /></label>
      <label>音频与字幕文件<input type="file" multiple accept={IMPORT_LIMITS.audioExtensions.map((extension) => "." + extension).join(",") + ",.srt,.json"} disabled={busy}
        onChange={(event) => { setError(""); try { setPairs(pairAudioFiles(Array.from(event.target.files ?? []))); } catch (error) { setPairs([]); setError((error as Error).message); } }} /></label>
      {pairs.length > 0 && <ol>{pairs.map((pair) => <li key={pair.name}>{pair.name} · {pair.subtitle.name}</li>)}</ol>}
      <div><label><input type="checkbox" checked={mergeSubtitles} disabled={busy} onChange={(event) => setMergeSubtitles(event.target.checked)} /> 合并相邻字幕（可选）</label>
        <p className="ngsl-count">默认关闭：每条原始字幕一道题。仅在字幕被拆得很碎时开启：相邻间隔不超过 {MERGE_LIMITS.maxGap} 秒，最多合并 {MERGE_LIMITS.maxCues} 条、{MERGE_LIMITS.maxWords} 个词、{MERGE_LIMITS.maxSeconds} 秒，遇句末标点停止。Ethan 始终保留原字幕边界。</p></div>
      <p className="ngsl-count">文件会复制到本机音频库，原文件不变。导入后，在 Ethan 后面的新标签里开始听写；句中词语也会出现在词卡的「真实语境」检索中。</p>
      <p className="ngsl-count">SRT 每条字幕先写英文、下一行可写中文。JSON 使用 {"{ lines: [{ start, end, en, zh }] }"}，时间单位为秒。</p>
      {error && <p role="alert">{error}</p>}
      {busy && <p role="status">{progress}</p>}
      <div className="scene-listening-actions"><button type="submit" className="btn btn-primary" disabled={busy || !pairs.length || !title.trim()}>{busy ? "正在导入…" : "导入并开始学习"}</button>
        <button type="button" className="btn btn-ghost" onClick={onClose}>{busy ? "取消导入" : "取消"}</button></div>
    </form>
  </Sheet>;
}
