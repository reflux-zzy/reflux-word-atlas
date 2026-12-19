import { useEffect, useState } from "react";
import type { CourseCollection } from "./courses/model";
export type AudioCollection = CourseCollection;
export function useAudioCollections() {
  return useAudioCatalog().collections;
}
export function useAudioCatalog() {
  const [ready, setReady] = useState(false);
  const [collections, setCollections] = useState<AudioCollection[]>([]);
  useEffect(() => {
    let live = true;
    let request = 0;
    const load = () => {
      const current = ++request;
      void fetch(import.meta.env.BASE_URL + "local/audio-library/collections?v=" + Date.now(), { cache: "no-store" })
      .then((response) => response.ok ? response.json() : [])
      .then((data) => { if (live && current === request && Array.isArray(data)) setCollections(data); }).catch(() => {}).finally(() => { if (live && current === request) setReady(true); });
    };
    load();
    window.addEventListener("audio-library-updated", load);
    return () => { live = false; window.removeEventListener("audio-library-updated", load); };
  }, []);
  return { collections, ready };
}
