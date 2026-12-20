import { execFile } from "node:child_process";
import fs from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import { isReadingPreviewId, safeLookupTerm, type ReadingPreview, type ReadingPreviewSummary } from "../src/features/reading/readingPreview";

const localAddress = /^(127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/i;

const readPreview = (file: string) => JSON.parse(fs.readFileSync(file, "utf8")) as ReadingPreview;
let summaries = new Map<string, { stamp: string; value?: ReadingPreviewSummary }>();

function chapterIndex(root: string, names: string[]): ReadingPreviewSummary[] {
  const current = new Map<string, { stamp: string; value?: ReadingPreviewSummary }>();
  for (const name of names) {
    const file = path.join(root, name);
    const stat = fs.statSync(file, { throwIfNoEntry: false });
    if (!stat?.isFile()) continue;
    const stamp = [stat.ino, stat.ctimeMs, stat.mtimeMs, stat.size].join(":");
    const cached = summaries.get(file);
    if (cached?.stamp === stamp) {
      current.set(file, cached);
      continue;
    }
    try {
      const { id, type, work, unit, words, audio } = readPreview(file);
      current.set(file, { stamp, value: { id, type, work, unit, wordCount: words.length, audioRef: audio ? {collectionId:audio.collection,trackId:audio.track} : null } });
    } catch {
      // Retry after the file changes and keep serving the remaining chapters.
      current.set(file, { stamp });
    }
  }
  summaries = current;
  return [...current.values()].flatMap(({ value }) => value ? [value] : []);
}

export function readingPreview(req: IncomingMessage, res: ServerResponse, next: () => void) {
  const url = new URL(req.url ?? "/", "http://localhost");
  if (!["/local/reading-previews", "/local/reading-preview/eudic"].includes(url.pathname)) return next();
  const host = req.headers.host ?? "";
  if (!localAddress.test(host) || !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress ?? "")) {
    res.writeHead(404).end();
    return;
  }
  res.setHeader("Cache-Control", "no-store");
  if (url.pathname === "/local/reading-preview/eudic") {
    const term = url.searchParams.get("term") ?? "";
    const origin = req.headers.origin;
    if (req.method !== "POST" || ![ `http://${host}`, `https://${host}` ].includes(origin ?? "") || !safeLookupTerm.test(term)) {
      res.writeHead(403).end();
      return;
    }
    const executable = process.platform === "win32" && [process.env.ProgramFiles, process.env["ProgramFiles(x86)"]]
      .filter((root): root is string => !!root)
      .map((root) => path.join(root, "eudic", "eudic.exe"))
      .find((file) => fs.existsSync(file));
    if (!executable) {
      res.writeHead(404).end();
      return;
    }
    const powershell = path.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
    execFile(powershell, ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", path.resolve("scripts/open-eudic.ps1"),
      "-Executable", executable, "-Term", term], { windowsHide: true, timeout: 10000 }, (error) => {
      if (res.destroyed) return;
      if (!error || error.code === 2) res.writeHead(error ? 200 : 204).end();
      else res.writeHead(error.code === 3 ? 409 : 500).end();
    });
    return;
  }
  if (req.method !== "GET") {
    res.writeHead(405).end();
    return;
  }
  const root = path.resolve(".local/reading-previews");
  const id = url.searchParams.get("id");
  if (id !== null && !isReadingPreviewId(id)) {
    res.writeHead(404).end();
    return;
  }
  try {
    if (id !== null) {
      const name = id + ".json";
      if (!fs.existsSync(path.join(root, name))) {
        res.writeHead(404).end();
        return;
      }
      const preview = readPreview(path.join(root, name));
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" }).end(JSON.stringify(preview));
      return;
    }
    const names = fs.existsSync(root) ? fs.readdirSync(root, { withFileTypes: true })
      .filter((file) => file.isFile() && file.name.endsWith(".json") && isReadingPreviewId(file.name.slice(0, -5)))
      .map((file) => file.name) : [];
    const previews = url.searchParams.get("index") === "1" ? chapterIndex(root, names) : names.flatMap((name) => {
      try { return [readPreview(path.join(root, name))]; }
      catch { return []; }
    });
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" }).end(JSON.stringify(previews));
  } catch {
    res.writeHead(500).end();
  }
}
