import assert from "node:assert/strict";
import { test } from "node:test";
import { bumpDay, defaultSettings, emptyProgress, exportBackup, importBackup, store, toggleBookmark } from "./store";
import { setWordStatus } from "./wordStatus";
import { parseProgressBackup } from "./mergeBackup";
import { syncKey } from "./progressSync";

test("actual store writes record operations and review logs which survive export and import", () => {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const originalStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const data = new Map<string, string>();
  Object.defineProperty(globalThis, "window", { configurable: true, value: { clearTimeout() {}, setTimeout: () => 1 } });
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
  } });
  try {
    store.useDataset("test");
    const initial = { ...emptyProgress("test"), ngslKnown: ["cat"] };
    assert.ok(importBackup(JSON.stringify({ app: "word-atlas", version: 2, progress: initial, settings: defaultSettings })).ok);
    store.progress((p) => setWordStatus(p, "cat", "学习中"));
    store.progress((p) => bumpDay(p, { n: 1, r: 1, c: 1, t: 4 }));
    toggleBookmark("cat"); toggleBookmark("cat");
    store.settings({ accent: "us" });
    const exported = exportBackup();
    const checked = parseProgressBackup(exported);
    assert.ok(checked.progress.cards.cat.journal);
    assert.equal(checked.progress.cards.cat.due, checked.progress.cards.cat.journal.events[0].at);
    assert.deepEqual(checked.progress.ngslKnown, []);
    assert.deepEqual(checked.progress.bookmarks, []);
    assert.ok(checked.progress.sync?.clocks[syncKey("bookmark", "cat")]);
    assert.ok(checked.progress.sync?.clocks[syncKey("word", "cat")]);
    assert.equal(Object.values(checked.progress.sync?.days ?? {})[0].events[0].delta.t, 4);
    assert.equal(checked.settings.accent, "us");
    assert.ok(importBackup(exported).ok);
    assert.deepEqual(parseProgressBackup(exportBackup()).progress, checked.progress);
    const session = { id: "active", started: Date.now(), steps: [], index: 0, graded: {}, newIds: [], reviewIds: [] };
    store.progress((p) => ({ ...p, session }));
    const clocks = structuredClone(store.get().progress.sync);
    store.applySynced(checked.progress, checked.settings);
    assert.equal(store.get().progress.session, session);
    assert.deepEqual(store.get().progress.sync, clocks);
  } finally {
    if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow); else Reflect.deleteProperty(globalThis, "window");
    if (originalStorage) Object.defineProperty(globalThis, "localStorage", originalStorage); else Reflect.deleteProperty(globalThis, "localStorage");
  }
});
