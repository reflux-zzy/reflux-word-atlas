import assert from "node:assert/strict";
import { test } from "node:test";
import { loadKnownWords, loadReadingPreferences, loadSpellingResults, loadStudyPosition, studyKeys } from "./studyStorage";

test("study records accept legacy keys and reject malformed data", () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const data = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: (key: string) => data.get(key) ?? null } });
  try {
    data.set(studyKeys.position("1"), "12");
    assert.equal(loadStudyPosition("1", 100), 12);
    assert.equal(loadStudyPosition("1", 10), 0);
    data.set(studyKeys.results("1"), '{"0":"independent","1":"invalid","2":"corrected","oops":"hint"}');
    assert.deepEqual(loadSpellingResults("1"), { 0: "independent", 2: "corrected" });
    data.set(studyKeys.known, '["cat",3,"cat"]');
    assert.deepEqual([...loadKnownWords()], ["cat"]);
    data.set(studyKeys.results("1"), "broken JSON");
    assert.deepEqual(loadSpellingResults("1"), {});
    assert.deepEqual(loadReadingPreferences(), { fontSize: 22, showMarks: true });
    data.set(studyKeys.readingSize, "28");
    data.set(studyKeys.readingMarks, "false");
    assert.deepEqual(loadReadingPreferences(), { fontSize: 28, showMarks: false });
    data.set(studyKeys.readingSize, "99");
    assert.equal(loadReadingPreferences().fontSize, 32);
    data.set(studyKeys.readingSize, "-2");
    assert.equal(loadReadingPreferences().fontSize, 18);
    data.set(studyKeys.readingSize, '"large"');
    assert.equal(loadReadingPreferences().fontSize, 22);
    data.set(studyKeys.readingMarks, "broken JSON");
    assert.equal(loadReadingPreferences().showMarks, true);
  } finally {
    if (original) Object.defineProperty(globalThis, "localStorage", original);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
});
