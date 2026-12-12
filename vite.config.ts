import { serveDictionary } from "./scripts/dictionary";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import fs from "node:fs";
import path from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import { localSpeech } from "./scripts/localSpeech";
import { audioLibrary } from "./scripts/audioLibrary";
import { ethanFile } from "./scripts/ethanPaths";
import { importAudio } from "./scripts/importAudio";
import { progressSyncMiddleware } from "./scripts/progressSync";
import { readingPreview } from "./scripts/readingPreview";

// Local-only content is never copied into dist or the public archive.
function localMedia(
  req: IncomingMessage,
  res: ServerResponse,
  next: () => void,
) {
  const route = (req.url || "").split("?")[0];
  const root = path.resolve(".local");
  if (route === "/local/catalog.json") {
    const file = path.join(root, "catalog.json");
    if (!fs.existsSync(file)) {
      res.statusCode = 404;
      res.end();
      return;
    }
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    fs.createReadStream(file).pipe(res);
    return;
  }
  const ethan = /^\/local\/(?:ethan-(?:catalog|wordmap)\.json|ethan-ngsl-coverage\.csv|ethan-episode-[1-9]\d?\/(?:lesson\.json|audio\.mp3))$/.test(route);
  const dictionary = route === "/local/ethan-dictionary";
  if ((ethan || dictionary) && (
    !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress ?? "") ||
    !/^(127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/i.test(req.headers.host ?? "") ||
    (req.method !== "GET" && req.method !== "HEAD")
  )) {
    res.statusCode = 404;
    res.end();
    return;
  }
  if (dictionary) {
    void serveDictionary(req, res);
    return;
  }
  const match = route.match(
    /^\/local\/media\/(image|uk|us|sentence)\/(\d{1,5})$/,
  );
  if (!match && !ethan) {
    next();
    return;
  }
  try {
    const map = match ? JSON.parse(fs.readFileSync(path.join(root, "media-map.json"), "utf8")) : null;
    const stored = match ? map[match[2]]?.[match[1]] : ethanFile(root, route.slice("/local/".length));
    const file =
      typeof stored === "string"
        ? path.isAbsolute(stored)
          ? stored
          : path.resolve(root, stored)
        : undefined;
    if (!file || !fs.existsSync(file)) {
      res.statusCode = 404;
      res.end();
      return;
    }
    const ext = path.extname(file).toLowerCase();
    const types: Record<string, string> = {
      ".png": "image/png",
      ".jpg": "image/jpeg",
      ".jpeg": "image/jpeg",
      ".webp": "image/webp",
      ".wav": "audio/wav",
      ".mp3": "audio/mpeg",
      ".m4a": "audio/mp4",
      ".csv": "text/csv; charset=utf-8",
      ".json": "application/json; charset=utf-8",
    };
    res.setHeader("Content-Type", types[ext] || "application/octet-stream");
    res.setHeader("Cache-Control", ethan ? "no-store" : "private, max-age=3600");
    res.setHeader("Accept-Ranges", "bytes");
    const size = fs.statSync(file).size;
    const range = req.headers.range;
    if (range) {
      const r = range.match(/^bytes=(\d+)-(\d*)$/);
      const start = r ? Number(r[1]) : -1;
      const end = r && r[2] ? Math.min(Number(r[2]), size - 1) : size - 1;
      if (start < 0 || start > end || start >= size) {
        res.statusCode = 416;
        res.setHeader("Content-Range", `bytes */${size}`);
        res.end();
        return;
      }
      res.statusCode = 206;
      res.setHeader("Content-Range", `bytes ${start}-${end}/${size}`);
      res.setHeader("Content-Length", end - start + 1);
      fs.createReadStream(file, { start, end }).pipe(res);
    } else {
      res.setHeader("Content-Length", size);
      fs.createReadStream(file).pipe(res);
    }
  } catch {
    res.statusCode = 404;
    res.end();
  }
}
export default defineConfig({
  // Deploy under a sub-path with ATLAS_BASE=/words/ npm run build
  base: process.env.ATLAS_BASE || "/",
  plugins: [
    react(),
    {
      name: "private-local-library",
      configureServer(server) {
        server.middlewares.use(localSpeech);
        server.middlewares.use(audioLibrary);
        server.middlewares.use(importAudio);
        server.middlewares.use(progressSyncMiddleware);
        server.middlewares.use(readingPreview);
        server.middlewares.use(localMedia);
      },
      configurePreviewServer(server) {
        server.middlewares.use(localSpeech);
        server.middlewares.use(audioLibrary);
        server.middlewares.use(importAudio);
        server.middlewares.use(progressSyncMiddleware);
        server.middlewares.use(readingPreview);
        server.middlewares.use(localMedia);
      },
    },
  ],
  server: { port: 5188, strictPort: true },
  preview: { port: 5188, strictPort: true },
  build: { chunkSizeWarningLimit: 600 },
});
