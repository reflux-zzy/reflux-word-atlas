import { useEffect, useState } from "react";
import { useAudioCollections } from "../useAudioCollections";
import { studyKeys } from "../ngsl/studyStorage";
import { courseReference } from "./sourceAdapter";

interface Coverage {
  uniqueWords: number;
  exact: number;
  ngslCovered: number;
  ngslTotal: number;
}
export function useCourseCatalog(library?: string) {
  const id = library ?? "ethan";
  const collections = useAudioCollections();
  const collection = collections.find((item) => item.id === id);
  const [wordmap, setWordmap] = useState<Readonly<Record<string, string>>>({});
  const [coverage, setCoverage] = useState<Coverage>();
  useEffect(() => {
    setWordmap({});
    setCoverage(undefined);
    if (id !== "ethan") return;
    const controller = new AbortController();
    const read = (file: string) =>
      fetch(import.meta.env.BASE_URL + "local/" + file, {
        signal: controller.signal,
      }).then((response) =>
        response.ok
          ? response.json()
          : Promise.reject(new Error("unavailable")),
      );
    void read("ethan-wordmap.json")
      .then(setWordmap)
      .catch(() => {});
    void read("ethan-catalog.json")
      .then((catalog) => setCoverage(catalog.coverage))
      .catch(() => {});
    return () => controller.abort();
  }, [id]);
  const series = collection?.title ?? (id === "ethan" ? "Ethan" : "导入课程");
  return {
    series,
    coverage,
    wordmap,
    selectionKey:
      id === "ethan" ? studyKeys.episode : "word-atlas:library-track:" + id,
    coverageUrl: import.meta.env.BASE_URL + "local/ethan-ngsl-coverage.csv",
    tracks: (collection?.tracks ?? []).map((track, index) => ({
      ...courseReference(id, series, track, import.meta.env.BASE_URL),
      number: index + 1,
    })),
  };
}
