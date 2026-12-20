import { AudioLines, ChevronDown } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { localReader, preferences, synthesize, voiceInfo, type VoiceInfo } from "../lib/kokoro";
import { previewAudioClip, type PreviewAudioTrack } from "../features/reading/readingPreview";
import { Speak } from "./Speak";

export function VoiceSettings() {
  const [info, setInfo] = useState<VoiceInfo>();
  const [message, setMessage] = useState("检查中…");
  const [options, change] = useState(preferences);
  function refresh() {
    voiceInfo()
      .then(setInfo)
      .catch(() => {
        setInfo(undefined);
        setMessage("未连接，请用词光快捷方式重新启动。");
      });
  }
  useEffect(() => {
    if (localReader()) refresh();
  }, []);
  if (!localReader()) return null;
  return (
    <section className="panel voice-settings">
      <h3 className="eyebrow">本地语音 · Kokoro</h3>
      <p className="muted">
        {info ? "已连接 · 共享缓存 " + (info.bytes / 1048576).toFixed(1) + " MB" : message}
        <button className="scene-word" onClick={refresh}>
          刷新
        </button>
      </p>
      <label>
        音色{" "}
        <select
          value={options.voice}
          onChange={(e) => {
            localStorage.setItem("word-atlas:tts-voice", e.target.value);
            change(preferences());
          }}
        >
          {(info?.voices ?? [options.voice]).map((v) => (
            <option value={v} key={v}>
              {v.startsWith("a") ? "美式" : "英式"}
              {v[1] === "f" ? "女声" : "男声"} · {v}
            </option>
          ))}
        </select>
      </label>
      <p>
        <label>
          语速{" "}
          <input
            type="range"
            min={0.75}
            max={1.5}
            step={0.05}
            value={options.speed}
            onChange={(e) => {
              localStorage.setItem("word-atlas:tts-speed", e.target.value);
              change(preferences());
            }}
          />{" "}
          {options.speed.toFixed(2)}×
        </label>
      </p>
      <Speak url={null} text="Every chapter opens a window into a different world." label="试听音色" />
      <p className="muted">点击时优先原声，缺少原声时在本机合成。音色与语速仅用于 AI 朗读。</p>
    </section>
  );
}

export function ChapterAudio({ paragraphs, audio }: { paragraphs: string[]; audio?: PreviewAudioTrack }) {
  const [count, setCount] = useState(0);
  const [status, setStatus] = useState("未开始");
  const active = useRef<AbortController | null>(null);
  const saved = useRef(preferences());
  useEffect(() => () => active.current?.abort(), []);
  if (!localReader()) return null;
  const todo = paragraphs.filter((p, i) => p.trim() && !previewAudioClip(audio, i));
  if (!todo.length) return null;
  function stop(reset: boolean) {
    active.current?.abort();
    active.current = null;
    if (reset) setCount(0);
    setStatus(reset ? "未开始" : "已暂停");
  }
  async function generate() {
    if (active.current) return;
    if (!count) saved.current = preferences();
    const controller = new AbortController();
    active.current = controller;
    setStatus("生成中");
    try {
      for (let i = count; i < todo.length; i++) {
        await synthesize(todo[i], controller.signal, saved.current);
        if (controller.signal.aborted) return;
        setCount(i + 1);
      }
      setStatus("已完成");
    } catch {
      if (!controller.signal.aborted) setStatus("生成失败，可重试");
    } finally {
      if (active.current === controller) active.current = null;
    }
  }
  return (
    <details className="chapter-audio">
      <summary>
        <AudioLines size={17} aria-hidden="true" />
        <span>本章 AI 朗读</span>
        <small aria-live="polite">{status === "未开始" ? todo.length + " 段可生成" : status + " · " + count + "/" + todo.length}</small>
        <ChevronDown size={16} aria-hidden="true" />
      </summary>
      {status !== "未开始" && <progress value={count} max={todo.length} aria-label="本章音频生成进度"/>}
      <div className="chapter-audio-body">
      <p>只补齐缺少原声的段落。离开后停止生成，已生成的音频会保留。</p>
      <div>
      {status === "生成中" ? (
        <button className="btn btn-ghost" onClick={() => stop(false)}>
          暂停
        </button>
      ) : (
        count < todo.length && (
          <button className="btn btn-ghost" onClick={generate}>
            {count ? "继续生成" : "生成整章"}
          </button>
        )
      )}
      {status !== "已完成" && (count > 0 || status === "生成中") && (
        <button className="scene-word" onClick={() => stop(true)}>
          取消任务
        </button>
      )}
      </div></div>
    </details>
  );
}
