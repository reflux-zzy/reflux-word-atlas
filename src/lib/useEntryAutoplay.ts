import { useEffect, useState } from "react";
import { useAtlas } from "../atlas/context";
import { useStore } from "../store/store";
import { play } from "./audio";

/** Shared card playback: headword, then the first example; actions cancel the queue. */
export function useEntryAutoplay(id: string | null, scope: string, fallbackWord?: string, originalSentence?: string,
  originalAudio?: { url: string; start: number; end: number }, requireExample = false) {
  const [attempt,retry] = useState(0);
  const [phase,setPhase] = useState<"playing"|"interrupted"|"done"|"failed">("playing");
  const atlas = useAtlas();
  const autoplay = useStore((s) => s.settings.autoplay);
  const accent = useStore((s) => s.settings.accent);
  const { url, start, end } = originalAudio ?? {};
  useEffect(() => {
    const ref = id ? atlas.byId.get(id) : undefined;
    const word = ref?.word ?? fallbackWord;
    if (!autoplay || !word) return;
    const controller = new AbortController();
    if (requireExample) setPhase("playing");
    const interrupt = () => {
      if(requireExample) setPhase(state=>state==="playing"?"interrupted":state);
      controller.abort();
    };
    const onClick = (event: MouseEvent) => {
      if (event.target instanceof Element && event.target.closest(scope) &&
          (event.type === "dblclick" || event.target.closest("button, a, summary"))) interrupt();
    };
    document.addEventListener("click", onClick, true);
    document.addEventListener("dblclick", onClick, true);
    void (async () => {
      const { signal } = controller;
      const result = requireExample && attempt > 0 ? "recorded" : await play(ref ? atlas.audio(ref, accent) : null, word, accent, 1, undefined, signal);
      if (signal.aborted) return;
      if (result === "stopped") return interrupt();
      if (originalSentence) {
        if (!url) return;
        const range = start !== undefined && end !== undefined ? { start, end } : undefined;
        await play(url, originalSentence, accent, 1, undefined, signal, range, false);
      } else if (ref) {
        const entry = await atlas.entry(ref.id);
        const recording = atlas.audio(entry, "ex");
        if (signal.aborted) return;
        const fallback = atlas.kind === "open" && entry.id === "mister" && !recording;
        const status = entry.ex[0] && (recording || fallback)
          ? await play(recording, entry.ex[0].en, accent, 1, undefined, signal, undefined, fallback)
          : "failed";
        if (requireExample && !signal.aborted)
          setPhase(status === "recorded" ? "done" : status === "stopped" ? "interrupted" : "failed");
      }
    })().catch(() => {
      if(requireExample && !controller.signal.aborted) setPhase("failed");
    });
    return () => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("dblclick", onClick, true);
      controller.abort();
    };
  }, [id, atlas, autoplay, accent, scope, fallbackWord, originalSentence, url, start, end, requireExample, attempt]);
  return {
    locked: requireExample && autoplay && !!id && (phase==="playing" || phase==="interrupted"),
    phase,
    replay: () => retry(n=>n+1),
  };
}
