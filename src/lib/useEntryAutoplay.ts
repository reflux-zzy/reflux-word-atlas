import { useEffect } from "react";
import { useAtlas } from "../atlas/context";
import { useStore } from "../store/store";
import { play } from "./audio";

/** Shared card playback: headword, then the first example; actions cancel the queue. */
export function useEntryAutoplay(id: string | null, scope: string, fallbackWord?: string, originalSentence?: string,
  originalAudio?: { url: string; start: number; end: number }) {
  const atlas = useAtlas();
  const autoplay = useStore((s) => s.settings.autoplay);
  const accent = useStore((s) => s.settings.accent);
  const { url, start, end } = originalAudio ?? {};
  useEffect(() => {
    const ref = id ? atlas.byId.get(id) : undefined;
    const word = ref?.word ?? fallbackWord;
    if (!autoplay || !word) return;
    const controller = new AbortController();
    const interrupt = () => controller.abort();
    const onClick = (event: MouseEvent) => {
      if (event.target instanceof Element && event.target.closest(scope) &&
          (event.type === "dblclick" || event.target.closest("button, a, summary"))) interrupt();
    };
    document.addEventListener("click", onClick, true);
    document.addEventListener("dblclick", onClick, true);
    void (async () => {
      const { signal } = controller;
      const result = await play(ref ? atlas.audio(ref, accent) : null, word, accent, 1, undefined, signal);
      if (signal.aborted || result === "stopped") return;
      if (originalSentence) {
        if (!url) return;
        const range = start !== undefined && end !== undefined ? { start, end } : undefined;
        await play(url, originalSentence, accent, 1, undefined, signal, range, false);
      } else if (ref) {
        const entry = await atlas.entry(ref.id);
        const recording = atlas.audio(entry, "ex");
        if (entry.ex[0] && recording) await play(recording, entry.ex[0].en, accent, 1, undefined, signal, undefined, false);
      }
    })().catch(() => { /* Manual playback remains available. */ });
    return () => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("dblclick", onClick, true);
      interrupt();
    };
  }, [id, atlas, autoplay, accent, scope, fallbackWord, originalSentence, url, start, end]);
}
