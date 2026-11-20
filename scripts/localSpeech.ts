import { execFile } from "node:child_process";
import path from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";

const loopback = ["127.0.0.1", "::1", "::ffff:127.0.0.1"];
const maxBytes = 12_000;

export function localSpeech(req: IncomingMessage, res: ServerResponse, next: () => void) {
  if (req.url?.split("?")[0] !== "/local/speech") return next();
  if (process.platform !== "win32" ||
      !loopback.includes(req.socket.remoteAddress ?? "") ||
      !/^(127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/i.test(req.headers.host ?? "") ||
      req.method !== "POST" || req.headers["content-type"] !== "application/json" ||
      (req.headers.origin && req.headers.origin !== "http://" + req.headers.host)) {
    res.writeHead(404).end();
    return;
  }

  let body = "";
  req.setEncoding("utf8");
  req.on("data", (chunk: string) => {
    if (res.writableEnded) return;
    body += chunk;
    if (Buffer.byteLength(body) > maxBytes) res.writeHead(413).end();
  });
  req.on("end", () => {
    if (res.writableEnded || res.destroyed) return;
    let input: { text?: unknown; accent?: unknown } | null;
    try {
      input = JSON.parse(body);
    } catch {
      res.writeHead(400).end();
      return;
    }
    if (typeof input?.text !== "string" || !input.text.trim() || input.text.length > 4000 ||
        (input.accent !== "uk" && input.accent !== "us")) {
      res.writeHead(400).end();
      return;
    }

    const powershell = path.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
    const child = execFile(powershell, ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "RemoteSigned", "-File", path.resolve("scripts/local-speech.ps1")],
      { encoding: "buffer", timeout: 15000, maxBuffer: 16_000_000, windowsHide: true }, (error, wav) => {
        if (res.destroyed || res.writableEnded) return;
        if (error || wav.subarray(0, 4).toString("ascii") !== "RIFF") {
          res.writeHead(503).end();
          return;
        }
        res.writeHead(200, { "Content-Type": "audio/wav", "Cache-Control": "no-store", "Content-Length": wav.length });
        res.end(wav);
      });
    child.stdin?.on("error", () => {});
    child.stdin?.end(JSON.stringify(input), "utf8");
    res.on("close", () => { if (!res.writableEnded) child.kill(); });
  });
}
