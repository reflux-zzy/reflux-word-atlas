import assert from "node:assert/strict";
import { test } from "node:test";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createProgressSyncService, verifyPrivate } from "./service";
import { defaultSettings, emptyProgress } from "../../src/store/store";
import { review, Rating } from "../../src/store/srs";
import { trackProgressChange } from "../../src/store/progressSync";
import type { ProgressBackup } from "../../src/store/mergeBackup";

const at = Date.UTC(2026, 10, 20);
const blank = (): ProgressBackup => ({ app: "word-atlas", version: 2, exported: new Date(at).toISOString(),
  progress: emptyProgress("word-atlas-open"), settings: { ...defaultSettings, onboarded: true } });
async function fixture() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "word-atlas-git-sync-"));
  const remote = path.join(root, "remote.git"), seed = path.join(root, "seed");
  await fs.mkdir(seed);
  const git = (cwd: string, ...args: string[]) => execFileSync("git", ["-c", `safe.directory=${cwd}`, ...args], { cwd, encoding: "utf8", windowsHide: true, stdio: ["pipe", "pipe", "pipe"] }).trim();
  git(root, "init", "--bare", remote); git(seed, "init", "-b", "main");
  git(seed, "config", "user.name", "Sync test"); git(seed, "config", "user.email", "sync-test@localhost");
  await fs.writeFile(path.join(seed, "README.md"), "Keep this file intact\n");
  git(seed, "add", "README.md"); git(seed, "commit", "-m", "Initial repository");
  git(seed, "remote", "add", "origin", remote); git(seed, "push", "origin", "main");
  const cleanup = async () => { assert.ok(path.resolve(root).startsWith(path.resolve(os.tmpdir()) + path.sep)); await fs.rm(root, { recursive: true, force: true }); };
  return { root, remote, seed, git, cleanup };
}

test("real Git transport bootstraps a second browser, merges offline reviews, acknowledges only applied data and avoids no-op commits", async () => {
  const f = await fixture();
  try {
    const service = createProgressSyncService({ root: path.join(f.root, "service"), remoteFor: () => f.remote, verifyPrivate: async () => {} });
    const a = await service.enable("test/private-progress"), b = await service.enable("test/private-progress");
    const initial = blank(); initial.progress.cards.cat = review(undefined, Rating.Good, at);
    initial.progress.ngslKnown = ["known"];
    initial.progress.days["2026-11-20"] = { n: 2, r: 2, c: 2, t: 5 };
    const first = await service.sync(a.token, initial);
    assert.equal(first.uploaded, true);
    assert.equal((await service.status(a.token)).lastSync, undefined);
    await service.acknowledge(a.token, first.receipt);
    const restored = await service.sync(b.token, blank());
    assert.ok(restored.backup.progress.cards.cat);
    await service.acknowledge(b.token, restored.receipt);
    const changed = (source: ProgressBackup, time: number, bookmark: string): ProgressBackup => ({ ...source,
      progress: trackProgressChange(source.progress, { ...source.progress,
        cards: { ...source.progress.cards, cat: review(source.progress.cards.cat, Rating.Good, time) },
        bookmarks: [bookmark], days: { "2026-11-20": { n: 3, r: 3, c: 3, t: 10 } },
      }, { at: time, id: bookmark }) });
    const aa = await service.sync(a.token, changed(first.backup, at + 86400000, "a"));
    await service.acknowledge(a.token, aa.receipt);
    const bb = await service.sync(b.token, changed(restored.backup, at + 172800000, "b"));
    assert.equal(bb.backup.progress.cards.cat.reps, 3);
    assert.deepEqual(bb.backup.progress.bookmarks, ["a", "b"]);
    assert.deepEqual(bb.backup.progress.days["2026-11-20"], { n: 4, r: 4, c: 4, t: 15 });
    await service.acknowledge(b.token, bb.receipt);
    const head = f.git(f.remote, "rev-parse", "refs/heads/main");
    const latest = await service.sync(a.token, aa.backup);
    assert.equal(latest.uploaded, false);
    assert.equal(f.git(f.remote, "rev-parse", "refs/heads/main"), head);
    assert.equal(f.git(f.remote, "show", "main:README.md"), "Keep this file intact");
    assert.equal(latest.backup.progress.cards.cat.reps, 3);
    await service.acknowledge(a.token, latest.receipt);
    await service.disable(a.token);
    await assert.rejects(service.sync(a.token, latest.backup), /已关闭/);
    assert.equal((await service.status(b.token)).enabled, true);
  } finally { await f.cleanup(); }
});

test("failed push preserves the browser input and outbox; retry succeeds without force or dropping records", async () => {
  const f = await fixture();
  try {
    const serviceRoot = path.join(f.root, "service");
    const service = createProgressSyncService({ root: serviceRoot, remoteFor: () => f.remote, verifyPrivate: async () => {} });
    const client = await service.enable("test/private-progress");
    const initial = blank(); initial.progress.ngslKnown = ["cat"];
    const hook = path.join(f.remote, "hooks", "pre-receive");
    await fs.writeFile(hook, "#!/bin/sh\nexit 1\n", { mode: 0o755 });
    await assert.rejects(service.sync(client.token, initial), /Git 操作失败/);
    assert.equal(f.git(f.remote, "ls-tree", "-r", "--name-only", "main"), "README.md");
    const clients = await fs.readdir(path.join(serviceRoot, "clients"));
    const directory = path.join(serviceRoot, "clients", clients[0]);
    assert.ok((await fs.readdir(path.join(directory, "recovery"))).length);
    assert.ok(await fs.stat(path.join(directory, "outbox.json")));
    await fs.unlink(hook);
    const retried = await service.sync(client.token, initial);
    assert.deepEqual(retried.backup.progress.ngslKnown, ["cat"]);
    await service.acknowledge(client.token, retried.receipt);
    await assert.rejects(fs.stat(path.join(directory, "outbox.json")), /ENOENT/);
  } finally { await f.cleanup(); }
});

test("visibility requires positive private metadata for the exact repository", async () => {
  const repo = "test/records";
  const good = { full_name: "Test/Records", private: true, visibility: "private" };
  await verifyPrivate(repo, async () => good);
  for (const metadata of [null, {}, { ...good, private: false }, { ...good, visibility: "internal" },
    { ...good, visibility: "public" }, { ...good, full_name: "test/renamed" }]) {
    await assert.rejects(verifyPrivate(repo, async () => metadata), /未确认为私有/);
  }
  await assert.rejects(verifyPrivate(repo, async () => { throw new Error("404 private details"); }),
    (error: Error) => error.message.includes("无法确认") && !error.message.includes("private details"));
});

test("rejects public targets at enable and again if visibility changes before push", async () => {
  const f = await fixture();
  try {
    let checks = 0;
    const service = createProgressSyncService({ root: path.join(f.root, "service"), remoteFor: () => f.remote,
      verifyPrivate: async (name) => {
        if (name === "test/public-progress" || ++checks === 3) throw new Error("不能上传到公开仓库");
      } });
    await assert.rejects(service.enable("test/public-progress"), /公开仓库/);
    const client = await service.enable("test/private-progress");
    await assert.rejects(service.sync(client.token, blank()), /公开仓库/);
    assert.equal(f.git(f.remote, "ls-tree", "-r", "--name-only", "main"), "README.md");
  } finally { await f.cleanup(); }
});

test("a competing device push is fetched and remerged without force", async () => {
  const f = await fixture();
  try {
    const b = createProgressSyncService({ root: path.join(f.root, "b"), remoteFor: () => f.remote, verifyPrivate: async () => {} });
    const bt = await b.enable("test/private-progress");
    let competing: ProgressBackup | undefined;
    let raced = false, passedFetchCheck = false;
    const a = createProgressSyncService({ root: path.join(f.root, "a"), remoteFor: () => f.remote,
      verifyPrivate: async () => {
        if (!competing) return;
        if (!passedFetchCheck) { passedFetchCheck = true; return; }
        const value = competing; competing = undefined; raced = true;
        const result = await b.sync(bt.token, value); await b.acknowledge(bt.token, result.receipt);
      } });
    const atoken = await a.enable("test/private-progress");
    const initial = blank(); initial.progress.ngslKnown = ["known"];
    const seed = await a.sync(atoken.token, initial); await a.acknowledge(atoken.token, seed.receipt);
    const copied = await b.sync(bt.token, blank()); await b.acknowledge(bt.token, copied.receipt);
    competing = { ...copied.backup, progress: trackProgressChange(copied.backup.progress,
      { ...copied.backup.progress, contextKnown: ["dog"] }, { at: at + 2, id: "b" }) };
    const local = { ...seed.backup, progress: trackProgressChange(seed.backup.progress,
      { ...seed.backup.progress, ngslKnown: ["known", "cat"] }, { at: at + 1, id: "a" }) };
    const result = await a.sync(atoken.token, local);
    assert.ok(raced);
    assert.deepEqual(result.backup.progress.ngslKnown, ["cat", "known"]);
    assert.deepEqual(result.backup.progress.contextKnown, ["dog"]);
    assert.equal(f.git(f.remote, "rev-list", "--count", "main"), "4");
  } finally { await f.cleanup(); }
});
