import assert from "node:assert/strict";
import { test } from "node:test";
import { subtitleSentences, type TimedCue } from "./sentenceStudy";
import { migrateSubtitleProgress, subtitleMapping } from "./subtitleMigration";
import { emptyProgress } from "../../store/store";

const cues: TimedCue[] = [
  { start: 0, end: 1, en: "First", zh: "首先" },
  { start: 1.1, end: 2, en: "we turn off the light.", zh: "我们关灯。" },
  { start: 2.1, end: 3, en: "Now we leave", zh: "现在我们离开" },
];
const groups = [{ title: "Room", breaks: [0, cues.length], vocabulary: [] }];
test("default subtitle layout preserves each source text, translation and range without requiring punctuation", () => {
  const result = subtitleSentences(cues, groups);
  assert.equal(result.length, cues.length);
  result.forEach((sentence, index) => { for (const key of ["en", "zh", "start", "end"] as const) assert.equal(sentence[key], cues[index][key]); });
  assert.equal(subtitleSentences([{ ...cues[0], en: "One. Two." }], [{ ...groups[0], breaks: [0, 1] }]).length, 1);
});
test("optional merge respects punctuation, pauses, duration and maximum cue count", () => {
  assert.deepEqual(subtitleSentences(cues, groups, true).map((sentence) => sentence.en), ["First we turn off the light.", "Now we leave"]);
  assert.equal(subtitleSentences([cues[0], { ...cues[1], start: 1.7 }], [{ ...groups[0], breaks: [0, 2] }], true).length, 2);
  assert.equal(subtitleSentences([cues[0], { ...cues[1], end: 16 }], [{ ...groups[0], breaks: [0, 2] }], true).length, 2);
  const many = Array.from({ length: 5 }, (_, i) => ({ start: i, end: i + 1, en: "fragment", zh: "" }));
  assert.equal(subtitleSentences(many, [{ ...groups[0], breaks: [0, 5] }], true).length, 2);
  assert.equal(subtitleSentences([cues[0], { ...cues[1], en: Array(26).fill("word").join(" ") }], [{ ...groups[0], breaks: [0, 2] }], true).length, 2);
});
test("legacy merged sentence reviews fan out to original cues without changing word progress or losing unrelated reviews", () => {
  const next = subtitleSentences(cues, groups);
  const old = [{ ...next[0], en: cues.map((cue) => cue.en).join(" "), end: 3 }];
  assert.deepEqual(subtitleMapping(old, next), [[0, 1, 2]]);
  const initial = { ...emptyProgress("test"), contextKnown: ["light"], ethanCards: { "dictation-2-0": null, unrelated: null } };
  const result = migrateSubtitleProgress(initial, "2", old, next);
  assert.deepEqual(Object.keys(result.ethanCards).sort(), ["dictation-2-0", "dictation-2-1", "dictation-2-2", "unrelated"]);
  assert.equal(result.contextKnown, initial.contextKnown);
  assert.deepEqual(Object.keys(initial.ethanCards), ["dictation-2-0", "unrelated"]);
});
