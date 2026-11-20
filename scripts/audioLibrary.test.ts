import assert from "node:assert/strict";
import { test } from "node:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { libraryCollections, resourcePath, searchLibrary } from "./audioLibrary";

test("library searches inflections, keeps directory/track order and returns neighboring sentences", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "atlas-audio-library-"));
  const save = (file: string, data: unknown) => {
    const target = path.join(root, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, JSON.stringify(data));
  };
  try {
    save("ethan-catalog.json", { episodes: [{ id: 3, title: "Ethan" }] });
    save("ethan-episode-3/lesson.json", { lines: [{ start: 0, end: 1, en: "I walked home.", zh: "我走回家。" }] });
    save("ethan-episode-3/audio.mp3", "audio");
    save("audio-library/second/lesson.json", { lines: [
      { start: 0, end: 1, en: "Hello.", zh: "你好。" },
      { start: 1, end: 2, en: "She walks home.", zh: "她走回家。" },
      { start: 2, end: 3, en: "Bye.", zh: "再见。" },
      { start: 3, end: 4, en: "A walkway.", zh: "人行道。" },
    ] });
    save("audio-library/second/audio.mp3", "audio");
    const track = { id: "two", title: "第二轨", order: 2, lesson: "second/lesson.json", audio: "second/audio.mp3" };
    save("audio-library/catalog.json", { collections: [
      { id: "later", title: "后面", order: 2, tracks: [track] },
      { id: "first", title: "前面", order: 1, tracks: [track, { ...track, id: "one", order: 1 }] },
    ] });
    assert.deepEqual(libraryCollections(root).map((item) => item.id), ["ethan", "first", "later"]);
    const result = searchLibrary(root, "walk");
    assert.equal(result.total, 4);
    assert.deepEqual(result.matches.map((item) => item.track), ["3", "one", "two", "two"]);
    assert.equal(result.matches[1].context.length, 3);
    assert.equal(result.matches[1].context[0].en, "Hello.");
    assert.equal(searchLibrary(root, "walk", 2).matches.length, 2);
    assert.equal(searchLibrary(root, "walkway").total, 3);
    assert.equal(resourcePath(path.join(root, "audio-library"), "../ethan-catalog.json"), undefined);
    assert.equal(resourcePath(root, path.join(root, "ethan-catalog.json")), undefined);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
