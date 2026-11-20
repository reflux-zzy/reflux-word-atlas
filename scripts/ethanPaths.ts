import fs from "node:fs";
import path from "node:path";

/** Keep existing URLs and progress IDs stable while moving the files on disk. */
export function ethanFile(localRoot: string, relative: string) {
  const root = path.join(localRoot, "audio-library/ethan");
  const metadata: Record<string, string> = {
    "ethan-catalog.json": "catalog.json", "ethan-wordmap.json": "wordmap.json", "ethan-ngsl-coverage.csv": "ngsl-coverage.csv",
  };
  const episode = /^ethan-episode-(\d+)\/(lesson\.json|audio\.mp3)$/.exec(relative);
  const target = metadata[relative] ?? (episode ? `episodes/${episode[1].padStart(3, "0")}/${episode[2]}` : undefined);
  const file = target && path.join(root, target);
  return file && fs.existsSync(file) ? file : path.join(localRoot, relative);
}
