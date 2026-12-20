import assert from "node:assert/strict";
import { test } from "node:test";
import { emptyProgress, sanitizeProgress } from "./store";
import { captureStudyRecords, mergeStudyRecords, readSharedStudyValue, validStudyRecord, writeStudyRecords } from "./studyRecords";

test("sentence results merge per sentence, positions follow later edits and cancellations survive", () => {
  const base = emptyProgress("test"), key = "word-atlas:ethan-spelling:1";
  const a = writeStudyRecords(base, key, { "1": "independent" }, {});
  const b = writeStudyRecords(base, key, { "2": "hint" }, {});
  const merged = { ...base, studyRecords: mergeStudyRecords(a.studyRecords, b.studyRecords) };
  assert.deepEqual(readSharedStudyValue(merged, key, {}), { "1": "independent", "2": "hint" });
  const deleted = writeStudyRecords(merged, key, { "2": "hint" }, { "1": "independent", "2": "hint" });
  const final = { ...base, studyRecords: mergeStudyRecords(deleted.studyRecords, merged.studyRecords) };
  assert.deepEqual(readSharedStudyValue(final, key, { "1": "independent" }), { "2": "hint" });
  const positioned = writeStudyRecords(base, "word-atlas:course-position:1", "unit-a", null);
  const moved = writeStudyRecords(positioned, "word-atlas:course-position:1", "unit-b", "unit-a");
  const restored = sanitizeProgress({ ...base, studyRecords: mergeStudyRecords(positioned.studyRecords, moved.studyRecords) }, "test");
  assert.equal(readSharedStudyValue(restored, "word-atlas:course-position:1", null), "unit-b");
});

test("legacy capture is idempotent, does not invent timestamps or read unrelated browser storage", () => {
  const entries = new Map([["word-atlas:reading-size", "28"], ["word-atlas:ethan-spelling:2", '{"0":"hint"}'], ["unrelated-password", '"never-copy"']]);
  const storage = { length: entries.size, key: (i: number) => [...entries.keys()][i], getItem: (key: string) => entries.get(key) ?? null } as Storage;
  const captured = captureStudyRecords(emptyProgress("test"), storage);
  assert.equal(Object.keys(captured.studyRecords!).length, 2);
  assert.ok(Object.values(captured.studyRecords!).every((entry) => entry.at === 0));
  assert.equal(captureStudyRecords(captured, storage), captured);
  const changed = writeStudyRecords(captured, "word-atlas:reading-size", 32, 28);
  assert.equal(captureStudyRecords(changed, storage), changed);
  assert.equal(readSharedStudyValue(changed, "word-atlas:reading-size", 28), 32);
  assert.ok(!validStudyRecord('["unrelated-password",null]', { at: 1, id: "x", value: "no" }));
  const other = writeStudyRecords(emptyProgress("test"), "word-atlas:reading-size", 22, 22, true);
  assert.throws(() => mergeStudyRecords(captured.studyRecords, other.studyRecords), /旧值不同/);
});

test("vocabulary source records survive sanitization, merge independently and preserve removals", () => {
  const base = emptyProgress("test");
  const akey = "word-atlas:vocabulary:clutter:1:2", bkey = "word-atlas:vocabulary:clutter:2:3";
  const item = { word: "clutter", course: "1", index: 2, sentence: "Remove the clutter.", start: 2, end: 4, reason: "peek" };
  const a = writeStudyRecords(base, akey, item, null);
  const b = writeStudyRecords(base, bkey, { ...item, course: "2", index: 3 }, null);
  const combined = sanitizeProgress({ ...base, studyRecords: mergeStudyRecords(a.studyRecords, b.studyRecords) }, "test");
  assert.equal(Object.keys(combined.studyRecords!).length, 2);
  const removed = writeStudyRecords(combined, akey, { ...item, removed: true }, item);
  const merged = { ...base, studyRecords: mergeStudyRecords(combined.studyRecords, removed.studyRecords) };
  assert.equal((readSharedStudyValue(merged, akey, null) as { removed: boolean }).removed, true);
  const stamp = Object.values(a.studyRecords!)[0];
  assert.ok(!validStudyRecord(JSON.stringify([akey, null]), { ...stamp, value: { ...item, secret: "not allowed" } }));
  assert.ok(!validStudyRecord(JSON.stringify([akey, null]), { ...stamp, value: { ...item, end: -1 } }));
});

test("sentence mastery and manual removal survive backup and merge", () => {
 const base=emptyProgress("test"), key="word-atlas:sentence-review:dictation-1-2";
 const mastered={status:"mastered",days:["2026-11-01","2026-11-05","2026-11-20"],lastDay:"2026-11-20",lastPassed:true};
 const a=writeStudyRecords(base,key,mastered,null);
 const b=writeStudyRecords(a,key,{status:"removed",days:[],lastDay:"",lastPassed:false},mastered);
 const merged=sanitizeProgress({...base,studyRecords:mergeStudyRecords(a.studyRecords,b.studyRecords)},"test");
 assert.equal((readSharedStudyValue(merged,key,null) as {status:string}).status,"removed");
});

test("sentence history survives backup and malformed counters are rejected", () => {
  const key = "word-atlas:sentence-review:dictation-1-2";
  const state = {status:"active",days:[],lastDay:"2026-11-01",lastPassed:false,
    history:{recent:["correct","wrong"], mistakes:1, streak:0}};
  const saved = writeStudyRecords(emptyProgress("test"),key,state,null);
  assert.deepEqual(readSharedStudyValue(sanitizeProgress(saved,"test"), key, null),state);
  const invalid = JSON.parse(JSON.stringify(saved));
  invalid.studyRecords[JSON.stringify([key,null])].value.history.mistakes = -1;
  assert.equal(readSharedStudyValue(sanitizeProgress(invalid,"test"), key, null),null);
});
