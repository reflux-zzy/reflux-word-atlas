import assert from "node:assert/strict";
import { test } from "node:test";
import { identifyCues } from "./identity";
import { coursePolicy } from "./sourcePolicy";
import {
  bindSentenceIdentities,
  loadCoursePosition,
  saveCoursePosition,
  loadCourseResults,
  saveCourseResults,
} from "./progressIdentity";
import { subtitleSentences } from "../ngsl/sentenceStudy";
import { store } from "../../store/store";

test("cue IDs survive text edits, reordering and duplicate-time cues remain distinct", () => {
  const cues = [
    { start: 0, end: 1, en: "A" },
    { start: 1, end: 2, en: "B" },
  ];
  const first = identifyCues(cues);
  const reordered = identifyCues([{ ...cues[1], en: "Edited" }, cues[0]]);
  assert.equal(first[0].id, reordered[1].id);
  assert.equal(first[1].id, reordered[0].id);
  assert.equal(
    new Set(identifyCues([cues[0], cues[0]]).map((cue) => cue.id)).size,
    2,
  );
  assert.throws(() =>
    identifyCues([
      { ...cues[0], id: "same" },
      { ...cues[1], id: "same" },
    ]),
  );
});

test("source policy fixes Ethan to raw subtitles and applies imported merge settings centrally", () => {
  const lesson = {
    title: "Test",
    source: "",
    author: "",
    mergeSubtitles: true,
    lines: [
      { start: 0, end: 1, en: "First", zh: "" },
      { start: 1, end: 2, en: "we leave.", zh: "" },
    ],
  };
  assert.equal(coursePolicy("ethan", "2", lesson).sentences.length, 2);
  assert.equal(coursePolicy("import-test", "001", lesson).sentences.length, 1);
});

test("stable progress aliases preserve position and results after insertion and reordering", () => {
  const descriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    "localStorage",
  );
  const windowDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    "window",
  );
  const initial = store.get().progress;
  const data = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => data.set(key, value),
    },
  });
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { setTimeout: () => 0, clearTimeout: () => {} },
  });
  try {
    const cues = [
      { start: 0, end: 1, en: "First.", zh: "" },
      { start: 1, end: 2, en: "Second.", zh: "" },
    ];
    const group = (length: number) => [
      { title: "Group", breaks: [0, length], vocabulary: [] },
    ];
    const initial = bindSentenceIdentities(
      "test",
      subtitleSentences(cues, group(2)),
    );
    saveCoursePosition("test", initial, 1);
    saveCourseResults("test", initial, { 1: "independent" });
    const changed = bindSentenceIdentities(
      "test",
      subtitleSentences(
        [{ start: 3, end: 4, en: "New.", zh: "" }, cues[1], cues[0]],
        group(3),
      ),
    );
    assert.deepEqual(
      changed.map((sentence) => sentence.progressIndex),
      [2, 1, 0],
    );
    assert.equal(loadCoursePosition("test", changed), 1);
    assert.deepEqual(loadCourseResults("test", changed), { 1: "independent" });
    const reversed = bindSentenceIdentities(
      "test",
      subtitleSentences([cues[1], cues[0]], group(2)),
    );
    assert.equal(loadCoursePosition("test", reversed), 0);
    assert.deepEqual(loadCourseResults("test", reversed), { 0: "independent" });
    const fragments = [
      { id: "a", start: 0, end: 1, en: "First", zh: "" },
      { id: "b", start: 1, end: 2, en: "we leave.", zh: "" },
    ];
    const raw = bindSentenceIdentities(
      "888",
      subtitleSentences(fragments, group(2)),
    );
    saveCourseResults("888", raw, { 0: "independent", 1: "hint" });
    saveCoursePosition("888", raw, 1);
    store.progress((progress) => ({
      ...progress,
      ethanCards: { ...progress.ethanCards, "dictation-888-0": null },
    }));
    const merged = bindSentenceIdentities(
      "888",
      subtitleSentences(fragments, group(2), true),
    );
    assert.equal(merged[0].progressIndex, 2);
    assert.deepEqual(loadCourseResults("888", merged), { 0: "hint" });
    assert.equal(loadCoursePosition("888", merged), 0);
    assert.ok(
      Object.hasOwn(store.get().progress.ethanCards, "dictation-888-2"),
    );
    assert.equal(store.get().progress.courseUnits["888"].length, 3);
  } finally {
    store.progress(() => initial);
    if (descriptor)
      Object.defineProperty(globalThis, "localStorage", descriptor);
    else Reflect.deleteProperty(globalThis, "localStorage");
    if (windowDescriptor)
      Object.defineProperty(globalThis, "window", windowDescriptor);
    else Reflect.deleteProperty(globalThis, "window");
  }
});
