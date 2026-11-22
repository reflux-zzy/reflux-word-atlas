import { useEffect } from "react";
import { useAtlas } from "../atlas/context";
import { useStore } from "../store/store";
import { play, stopAudio } from "./audio";

/** Shared card playback: headword, then the first example; actions cancel the queue. */
export function useEntryAutoplay(id: string | null, scope: string) {
  const atlas = useAtlas();
  const autoplay = useStore((s) => s.settings.autoplay);
  const accent = useStore((s) => s.settings.accent);
  useEffect(() => {
    if (!id) return;
    const ref = atlas.byId.get(id);
    if (!autoplay || !ref) return;
    let cancelled = false;
    const interrupt = () => { cancelled = true; stopAudio(); };
    const onClick = (event: MouseEvent) => {
      if (event.target instanceof Element && event.target.closest(scope) &&
          (event.type === "dblclick" || event.target.closest("button, a, summary"))) interrupt();
    };
    document.addEventListener("click", onClick, true);
    document.addEventListener("dblclick", onClick, true);
    void (async () => {
      const result = await play(atlas.audio(ref, accent), ref.word, accent);
      if (cancelled || result === "stopped") return;
      const entry = await atlas.entry(id);
      if (!cancelled && entry.ex[0]) await play(atlas.audio(entry, "ex"), entry.ex[0].en, accent);
    })().catch(() => { /* Manual playback remains available. */ });
    return () => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("dblclick", onClick, true);
      interrupt();
    };
  }, [id, atlas, autoplay, accent, scope]);
}
