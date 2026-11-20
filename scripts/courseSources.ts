import fs from "node:fs";
import { ethanFile } from "./ethanPaths";

export interface LocalTrack {
  id: string;
  title: string;
  order: number;
  lesson: string;
  audio: string;
  studyId?: number;
}
export interface LocalCollection {
  id: string;
  title: string;
  order: number;
  tracks: LocalTrack[];
}

/** Built-in source adapter. User collections use the ordinary library catalog. */
export function builtinCollections(localRoot: string): LocalCollection[] {
  try {
    const catalog = JSON.parse(
      fs.readFileSync(ethanFile(localRoot, "ethan-catalog.json"), "utf8"),
    );
    const tracks = catalog.episodes
      .filter(
        (item: { id: unknown; title: unknown }) =>
          Number.isInteger(item.id) &&
          Number(item.id) > 0 &&
          typeof item.title === "string",
      )
      .map((item: { id: number; title: string }) => ({
        id: String(item.id),
        title: item.title,
        order: item.id,
        studyId: item.id,
        lesson: ethanFile(localRoot, `ethan-episode-${item.id}/lesson.json`),
        audio: ethanFile(localRoot, `ethan-episode-${item.id}/audio.mp3`),
      }));
    return [{ id: "ethan", title: "Ethan", order: -1, tracks }];
  } catch {
    return [];
  }
}
