import assert from "node:assert/strict";
import { test } from "node:test";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { defaultSettings, emptyProgress } from "../src/store/store";
import { parseProgressBackup } from "../src/store/mergeBackup";

test("merge CLI validates before writing, never overwrites inputs/output, and supports check-only", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "word-atlas-merge-"));
  const a = path.join(root, "a.json"), b = path.join(root, "b.json"), output = path.join(root, "merged.json");
  const source = JSON.stringify({ app: "word-atlas", version: 2, exported: "2026-11-20T00:00:00Z", progress: emptyProgress("test"), settings: defaultSettings });
  const run = (...args: string[]) => spawnSync(process.execPath, ["--import", "tsx", "scripts/merge-progress.ts", "--local", a, "--remote", b, ...args], { encoding: "utf8" });
  try {
    await fs.writeFile(a, source); await fs.writeFile(b, source);
    assert.equal(run("--check").status, 0);
    assert.equal(run("--out", output).status, 0);
    const merged = await fs.readFile(output, "utf8");
    assert.equal(parseProgressBackup(merged).progress.datasetId, "test");
    assert.equal(run("--out", output).status, 1);
    assert.equal(await fs.readFile(output, "utf8"), merged);
    assert.equal(run("--out", a).status, 1);
    assert.equal(await fs.readFile(a, "utf8"), source);
    const conflicting = JSON.parse(source); conflicting.progress.ngslKnown = ["cat"];
    await fs.writeFile(b, JSON.stringify(conflicting));
    const noOutput = path.join(root, "conflict.json");
    assert.equal(run("--out", noOutput).status, 1);
    await assert.rejects(fs.stat(noOutput), /ENOENT/);
    assert.equal(run("--base", a, "--out", noOutput).status, 0);
    assert.deepEqual(parseProgressBackup(await fs.readFile(noOutput, "utf8")).progress.ngslKnown, ["cat"]);
  } finally {
    assert.ok(path.resolve(root).startsWith(path.resolve(os.tmpdir()) + path.sep));
    await fs.rm(root, { recursive: true });
  }
});
