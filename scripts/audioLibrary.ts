import fs from "node:fs";
import path from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { TimedCue } from "../src/local/ngsl/sentenceStudy";
import { coursePolicy } from "../src/local/courses/sourcePolicy";
import type { AudioOccurrence, LibrarySentence } from "../src/local/audioLibrary";
import { builtinCollections, type LocalTrack as Track, type LocalCollection as Collection } from "./courseSources";

const read = (file: string) => JSON.parse(fs.readFileSync(file, "utf8"));
const safeId = (value: unknown): value is string => typeof value === "string" && /^[a-z0-9][a-z0-9_-]{0,79}$/i.test(value);
const compare = (a: { order: number; id: string }, b: { order: number; id: string }) => a.order - b.order || a.id.localeCompare(b.id, "en", { numeric: true });

export function resourcePath(root: string, relative: unknown): string | undefined {
  if (typeof relative !== "string" || path.isAbsolute(relative)) return;
  const file = path.resolve(root, relative);
  const rel = path.relative(root, file);
  if (!rel || rel.startsWith("..") || path.isAbsolute(rel) || !fs.existsSync(file)) return;
  const real = fs.realpathSync(file);
  const realRel = path.relative(fs.realpathSync(root), real);
  if (realRel.startsWith("..") || path.isAbsolute(realRel) || !fs.statSync(real).isFile()) return;
  return real;
}

export function libraryCollections(localRoot: string): Collection[] {
  const collections: Collection[] = builtinCollections(localRoot);
  const root = path.join(localRoot, "audio-library");
  try {
    const catalog = read(path.join(root, "catalog.json"));
    for (const collection of catalog.collections ?? []) {
      if (!safeId(collection.id) || collections.some((item) => item.id === collection.id) ||
          typeof collection.title !== "string" || !Array.isArray(collection.tracks)) continue;
      const tracks: Track[] = [];
      for (const track of collection.tracks) {
        if (!safeId(track.id) || tracks.some((item) => item.id === track.id) || typeof track.title !== "string") continue;
        const lesson = resourcePath(root, track.lesson);
        const audio = resourcePath(root, track.audio);
        if (lesson && audio) tracks.push({ id: track.id, title: track.title,
          order: Number.isFinite(track.order) ? track.order : tracks.length, lesson, audio,
          studyId: Number.isSafeInteger(track.studyId) ? track.studyId : undefined });
      }
      collections.push({ id: collection.id, title: collection.title,
        order: Math.max(0, Number.isFinite(collection.order) ? collection.order : collections.length), tracks });
    }
  } catch { /* The optional imported library has not been created yet. */ }
  return collections.sort(compare).map((collection) => ({ ...collection, tracks: collection.tracks.sort(compare) }));
}

const sentenceCache = new Map<string, { stamp: string; sentences: LibrarySentence[] }>();
function trackSentences(collection: Collection, track: Track) {
  const stat = fs.statSync(track.lesson);
  const stamp = `${stat.mtimeMs}:${stat.size}`;
  const cached = sentenceCache.get(track.lesson);
  if (cached?.stamp === stamp) return cached.sentences;
  const lesson = read(track.lesson);
  const lines: TimedCue[] = (lesson.lines ?? []).filter((line: TimedCue) =>
    typeof line.en === "string" && Number.isFinite(line.start) && Number.isFinite(line.end) && line.start >= 0 && line.end > line.start)
    .map((line: TimedCue) => ({ ...line, zh: typeof line.zh === "string" ? line.zh : "" }));
  const sentences = coursePolicy(collection.id, track.id, { ...lesson, lines }).sentences;
  sentenceCache.set(track.lesson, { stamp, sentences });
  return sentences;
}

let forms: Record<string, Record<string, string[]>> | undefined;
export function searchLibrary(localRoot: string, word: string, offset = 0) {
  forms ??= read(path.resolve("src/local/ngsl/english-inflections.json"));
  const variants = [...new Set([word.toLowerCase(), ...Object.values(forms?.[word.toLowerCase()] ?? {}).flat()])];
  const escaped = variants.map((value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const pattern = new RegExp(`(?<![a-z])(?:${escaped.join("|")})(?![a-z])`, "i");
  const matches: AudioOccurrence[] = [];
  let total = 0;
  for (const collection of libraryCollections(localRoot)) for (const track of collection.tracks) {
    try {
      const sentences = trackSentences(collection, track);
      sentences.forEach((sentence, index) => {
        if (!pattern.test(sentence.en)) return;
        if (total++ < offset || matches.length >= 40) return;
        const params = new URLSearchParams({ collection: collection.id, track: track.id });
        matches.push({ collection: collection.id, collectionTitle: collection.title, track: track.id, trackTitle: track.title,
          sentenceIndex: index, sentence, context: sentences.slice(Math.max(0, index - 1), index + 2),
          audio: "local/audio-library/media?" + params });
      });
    } catch { /* One missing or malformed lesson must not break the whole library. */ }
  }
  return { total, matches, variants };
}

export function audioLibrary(req: IncomingMessage, res: ServerResponse, next: () => void) {
  const url = new URL(req.url ?? "/", "http://localhost");
  if (!["/local/audio-library/search", "/local/audio-library/media", "/local/audio-library/collections", "/local/audio-library/lesson"].includes(url.pathname)) { next(); return; }
  if (!["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress ?? "") ||
      !/^(127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/i.test(req.headers.host ?? "") ||
      !["GET", "HEAD"].includes(req.method ?? "")) { res.statusCode = 404; res.end(); return; }
  const root = path.resolve(".local");
  try {
    if (url.pathname.endsWith("/collections")) {
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.setHeader("Cache-Control", "no-store");
      res.end(JSON.stringify(libraryCollections(root).map((collection) => ({
        id: collection.id, title: collection.title, tracks: collection.tracks.map((track) => {
          let hash = 0;
          for (const ch of collection.id + ":" + track.id) hash = (Math.imul(hash, 31) + ch.charCodeAt(0)) >>> 0;
          return { id: track.id, title: track.title, studyId: track.studyId ?? hash + 1000000000 };
        }),
      })))); return;
    }
    if (url.pathname.endsWith("/search")) {
      const word = url.searchParams.get("word")?.trim() ?? "";
      if (!/^[a-z][a-z '\-’]{0,79}$/i.test(word)) { res.statusCode = 400; res.end(); return; }
      const offset = Math.max(0, Math.min(100000, Math.floor(Number(url.searchParams.get("offset")) || 0)));
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.setHeader("Cache-Control", "no-store");
      res.end(JSON.stringify(searchLibrary(root, word, offset)));
      return;
    }
    const collection = libraryCollections(root).find((item) => item.id === url.searchParams.get("collection"));
    const track = collection?.tracks.find((item) => item.id === url.searchParams.get("track"));
    if (!track) { res.statusCode = 404; res.end(); return; }
    if (url.pathname.endsWith("/lesson")) {
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.setHeader("Cache-Control", "no-store");
      res.end(fs.readFileSync(track.lesson)); return;
    }
    const size = fs.statSync(track.audio).size;
    const ext = path.extname(track.audio).toLowerCase();
    res.setHeader("Content-Type", ({ ".mp3": "audio/mpeg", ".wav": "audio/wav", ".m4a": "audio/mp4", ".ogg": "audio/ogg" } as Record<string, string>)[ext] ?? "application/octet-stream");
    res.setHeader("Accept-Ranges", "bytes");
    const range = req.headers.range;
    let start = 0, end = size - 1;
    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (!match || (!match[1] && !match[2])) { res.statusCode = 416; res.setHeader("Content-Range", `bytes */${size}`); res.end(); return; }
      start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
      end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
      if (start > end || start >= size) { res.statusCode = 416; res.setHeader("Content-Range", `bytes */${size}`); res.end(); return; }
      res.statusCode = 206;
      res.setHeader("Content-Range", `bytes ${start}-${end}/${size}`);
    }
    res.setHeader("Content-Length", end - start + 1);
    if (req.method === "HEAD") { res.end(); return; }
    const stream = fs.createReadStream(track.audio, { start, end });
    stream.on("error", () => res.destroy());
    res.on("close", () => stream.destroy());
    stream.pipe(res);
  } catch { if (!res.headersSent) res.statusCode = 503; res.end(); }
}
