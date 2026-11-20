import assert from "node:assert/strict";
import { test } from "node:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createImportStorage } from "./storage";

test("import storage commits validated resources with persisted IDs, cancels partial uploads and preserves originals", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "atlas-import-storage-"));
  const storage = createImportStorage(root);
  const input = {
    title: "Course",
    mergeSubtitles: true,
    tracks: [
      {
        name: "01",
        size: 4,
        extension: "wav",
        format: "json",
        subtitle: JSON.stringify({
          lines: [{ start: 0, end: 1, en: "Hello." }],
        }),
      },
    ],
  };
  async function* chunks(size: number) {
    yield new Uint8Array(size);
  }
  try {
    const first = storage.create(input);
    await assert.rejects(storage.upload(first.id, 0, chunks(2)));
    assert.throws(() => storage.commit(first.id));
    storage.cancel(first.id);
    assert.equal(fs.existsSync(path.join(root, ".imports", first.id)), false);
    const second = storage.create(input);
    await storage.upload(second.id, 0, chunks(4));
    const result = storage.commit(second.id);
    const lesson = JSON.parse(
      fs.readFileSync(path.join(root, result.id, "001/lesson.json"), "utf8"),
    );
    assert.ok(lesson.lines[0].id);
    assert.equal(lesson.lines[0].en, "Hello.");
    assert.equal(lesson.mergeSubtitles, true);
    assert.throws(() => storage.create(input), /同名/);
    assert.throws(() =>
      storage.create({
        ...input,
        title: "Invalid",
        tracks: [{ ...input.tracks[0], subtitle: "[]" }],
      }),
    );
  } finally {
    assert.ok(path.basename(root).startsWith("atlas-import-storage-"));
    fs.rmSync(root, { recursive: true, force: true });
  }
});
