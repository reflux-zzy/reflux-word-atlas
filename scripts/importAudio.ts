import path from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import { createImportStorage } from "./audioImport/storage";
export { parseImportSubtitles } from "./audioImport/subtitleParsers";
export type { ImportCue } from "./audioImport/subtitleParsers";
const imports = createImportStorage(path.resolve(".local/audio-library"));

async function body(req: IncomingMessage, limit: number) {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of req) {
    size += part.length;
    if (size > limit) throw new Error("导入清单太大");
    parts.push(part);
  }
  return Buffer.concat(parts).toString("utf8");
}

export function importAudio(
  req: IncomingMessage,
  res: ServerResponse,
  next: () => void,
) {
  const url = new URL(req.url ?? "/", "http://localhost");
  if (!url.pathname.startsWith("/local/audio-library/import")) {
    next();
    return;
  }
  const send = (status: number, value: unknown) => {
    if (res.destroyed) return;
    res.statusCode = status;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.end(JSON.stringify(value));
  };
  if (
    !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(
      req.socket.remoteAddress ?? "",
    ) ||
    !/^(127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/i.test(
      req.headers.host ?? "",
    ) ||
    (req.headers.origin &&
      req.headers.origin !== `http://${req.headers.host}`) ||
    req.headers["sec-fetch-site"] === "cross-site"
  ) {
    send(403, { error: "只能从本机词光导入" });
    return;
  }
  void (async () => {
    imports.expire();
    if (url.pathname.endsWith("/start") && req.method === "POST") {
      if (!req.headers["content-type"]?.startsWith("application/json"))
        throw new Error("清单必须为 JSON");
      const result = imports.create(
        JSON.parse(await body(req, 16 * 1024 * 1024)),
      );
      if (res.destroyed) imports.cancel(result.id);
      else send(200, result);
      return;
    }
    const match =
      /^\/local\/audio-library\/import\/(import-[a-f0-9-]+)(?:\/(\d+|commit))?$/.exec(
        url.pathname,
      );
    if (!match || !imports.has(match[1])) {
      send(404, { error: "导入任务已过期，请重新选择文件" });
      return;
    }
    const id = match[1];
    if (req.method === "DELETE" && !match[2]) {
      imports.cancel(id);
      send(200, { ok: true });
      return;
    }
    if (req.method === "PUT" && /^\d+$/.test(match[2] ?? "")) {
      await imports.upload(id, Number(match[2]), req);
      send(200, { ok: true });
      return;
    }
    if (req.method === "POST" && match[2] === "commit") {
      send(200, imports.commit(id));
      return;
    }
    send(405, { error: "不支持的操作" });
  })().catch((error) =>
    send(400, { error: error instanceof Error ? error.message : "导入失败" }),
  );
}
