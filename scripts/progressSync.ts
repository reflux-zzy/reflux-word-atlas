import path from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import { createProgressSyncService } from "./progressSync/service";
import { MergeConflict } from "../src/store/mergeBackup";

export function createProgressSyncMiddleware(service = createProgressSyncService({ root: path.resolve(".local/progress-sync") })) {
  return (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const route = (req.url ?? "").split("?")[0];
    if (!route.startsWith("/local/progress-sync/")) { next(); return; }
    const send = (code: number, value: unknown) => {
      res.statusCode = code; res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.setHeader("Cache-Control", "no-store"); res.end(JSON.stringify(value));
    };
    const host = req.headers.host ?? "";
    if (!["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress ?? "") ||
        !/^(127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/i.test(host) || req.headers["sec-fetch-site"] === "cross-site" ||
        (req.method !== "GET" && req.headers.origin !== `http://${host}`) ||
        (req.headers.origin && req.headers.origin !== `http://${host}`)) {
      send(403, { error: "只能由本机词光页面访问同步服务。" }); return;
    }
    void (async () => {
      const token = typeof req.headers["x-word-atlas-sync"] === "string" ? req.headers["x-word-atlas-sync"] : undefined;
      if (route.endsWith("/status") && req.method === "GET") { send(200, await service.status(token)); return; }
      if (req.method !== "POST" || !req.headers["content-type"]?.startsWith("application/json")) { send(405, { error: "需要 JSON 请求。" }); return; }
      const parts: Buffer[] = []; let size = 0;
      for await (const part of req) { size += part.length; if (size > 30 * 1024 * 1024) throw new Error("同步内容超过 30 MiB。"); parts.push(part); }
      const body = JSON.parse(Buffer.concat(parts).toString("utf8"));
      if (route.endsWith("/enable") && body.consent === true) { send(200, await service.enable(body.repository)); return; }
      if (!token) { send(401, { error: "此浏览器尚未授权同步。" }); return; }
      if (route.endsWith("/sync")) { send(200, await service.sync(token, body.backup)); return; }
      if (route.endsWith("/ack")) { send(200, await service.acknowledge(token, body.receipt)); return; }
      if (route.endsWith("/disable")) { send(200, await service.disable(token)); return; }
      send(404, { error: "没有这个同步操作。" });
    })().catch((error) => send(error instanceof MergeConflict ? 409 : 400, {
      error: error instanceof Error ? error.message : "同步失败，原有进度已保留。",
      conflicts: error instanceof MergeConflict ? error.conflicts : undefined,
    }));
  };
}
export const progressSyncMiddleware = createProgressSyncMiddleware();
