import { localReader } from "../lib/kokoro";
import { Volume2, LoaderCircle, Square } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { play } from "../lib/audio";
import { toast } from "./Toast";

export function Speak({
  url,
  text,
  accent = "uk",
  label,
  size = "md",
  rate = 1,
  className = "",
  kbd,
  range,
  autoPlay = false,
  onActivate,
  onHeard,
}: {
  url: string | null;
  text: string;
  accent?: "uk" | "us";
  label?: React.ReactNode;
  size?: "sm" | "md" | "lg";
  rate?: number;
  className?: string;
  kbd?: string;
  autoPlay?: boolean;
  onActivate?: () => void;
  onHeard?: () => void;
  range?: { start: number; end: number };
}) {
  const [phase, setPhase] = useState<"idle" | "waiting" | "playing">("idle");
  const task = useRef<AbortController | null>(null);
  const on = phase !== "idle";
  const compact = className === "reading-paragraph-speak" || className === "inline-voice";
  useEffect(
    () => () => {
      task.current?.abort();
    },
    [text, url],
  );
  const started = useRef(false);
  const run = useCallback(async () => {
    started.current = true;
    if (task.current) {
      task.current.abort();
      return;
    }
    const request = new AbortController();
    task.current = request;
    setPhase("waiting");
    try {
      const result = await play(url, text, accent, rate, onHeard, request.signal, range, !range, true, () => {
          setPhase("playing");
          onHeard?.();
        },
      );
      if (result === "unsupported") toast("没有可用的本机英文语音。", "warn");
      if (result === "failed")
        toast(
          localReader()
            ? "无法朗读，请检查「我的」里的本地语音服务。"
            : range
              ? "原声暂时无法播放。"
              : "系统朗读暂时无法播放。",
          "warn",
        );
    } finally {
      task.current = null;
      setPhase("idle");
    }
  }, [url, text, accent, rate, range, onHeard]);
  useEffect(() => {
    if (!autoPlay || started.current) return;
    const timer = window.setTimeout(() => {
      if (!started.current) void run();
    }, 0);
    return () => clearTimeout(timer);
  }, [autoPlay, run]);
  return (
    <button
      type="button"
      className={`speak speak-${size} ${on ? "is-on" : ""} ${label ? "has-label" : ""} ${className}`}
      onClick={e => { e.stopPropagation(); onActivate?.(); void run(); }}
      aria-label={on ? "停止朗读" : typeof label === "string" ? `朗读 ${label}` : `朗读 ${text}`}
      title={
        on
          ? phase === "waiting"
            ? "准备中 · 点击停止"
            : "停止朗读"
          : compact && typeof label === "string"
            ? label
            : kbd
              ? `朗读（${kbd}）`
              : url
                ? "优先播放原声"
                : localReader()
                  ? "AI 朗读"
                  : "系统朗读"
      }
    >
      <span className="speak-icon">
        {compact && on ? (
          phase === "waiting" ? (
            <LoaderCircle size={15} className="voice-spin" />
          ) : (
            <Square size={11} fill="currentColor" />
          )
        ) : (
          <Volume2 size={size === "lg" ? 22 : size === "sm" ? 15 : 18} strokeWidth={1.8} />
        )}
        <span className="speak-waves" />
      </span>
      {label && (
        <span className="speak-label">
          {compact && on ? (phase === "waiting" ? "准备中 · 停止" : "播放中 · 停止") : label}
        </span>
      )}
    </button>
  );
}
