import assert from "node:assert/strict";
import { test } from "node:test";
import http from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createProgressSyncMiddleware } from "./progressSync";
import { createProgressSyncService } from "./progressSync/service";

test("HTTP sync authorization is local, same-origin and per-browser; disabling one client leaves another enabled", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "word-atlas-sync-http-"));
  const middleware = createProgressSyncMiddleware(createProgressSyncService({ root, verifyPrivate: async () => {} }));
  const server = http.createServer((req, res) => middleware(req, res, () => { res.statusCode = 404; res.end(); }));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address() as import("node:net").AddressInfo;
  const origin = `http://127.0.0.1:${address.port}`;
  const request = (action: string, body?: unknown, token?: string, from = origin) => fetch(`${origin}/local/progress-sync/${action}`, {
    method: body ? "POST" : "GET", headers: { ...(body ? { "Content-Type": "application/json", Origin: from } : {}), ...(token ? { "X-Word-Atlas-Sync": token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  try {
    assert.equal((await request("status")).status, 200);
    assert.equal((await request("enable", { repository: "test/private", consent: true }, undefined, "https://evil.example")).status, 403);
    const a = await (await request("enable", { repository: "test/private", consent: true })).json();
    const b = await (await request("enable", { repository: "test/private", consent: true })).json();
    assert.notEqual(a.token, b.token);
    assert.equal((await request("sync", { backup: {} })).status, 401);
    assert.equal((await request("disable", {}, a.token, "https://evil.example")).status, 403);
    assert.equal((await (await request("status", undefined, a.token)).json()).enabled, true);
    assert.equal((await request("disable", {}, a.token)).status, 200);
    assert.equal((await (await request("status", undefined, a.token)).json()).enabled, false);
    assert.equal((await (await request("status", undefined, b.token)).json()).enabled, true);
  } finally {
    await new Promise<void>((resolve) => { server.close(() => resolve()); server.closeAllConnections(); });
    assert.ok(path.resolve(root).startsWith(path.resolve(os.tmpdir()) + path.sep));
    await fs.rm(root, { recursive: true });
  }
});
