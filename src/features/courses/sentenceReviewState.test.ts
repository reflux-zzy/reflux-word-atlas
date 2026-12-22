import assert from "node:assert/strict";
import { test } from "node:test";
import { emptyProgress, sanitizeProgress } from "../../store/store";
import { readSharedStudyValue, writeStudyRecords, mergeStudyRecords } from "../../store/studyRecords";
import { quickResult, resultKey, roundKey, finishSentence, quickQueue, nextSentenceState, type SentenceReviewState } from "./sentenceReviewState";
const active = (): SentenceReviewState => ({status:"active",days:[],lastDay:"",lastPassed:false});
test("three distinct practice days graduate; skipped days do not break the streak", () => {
 let state = nextSentenceState(active(),true,"2026-11-01");
 state = nextSentenceState(state,true,"2026-11-01"); assert.equal(state.days.length,1);
 state = nextSentenceState(state,true,"2026-11-05"); assert.equal(state.status,"active");
 state = nextSentenceState(state,true,"2026-11-20"); assert.equal(state.status,"mastered");
});
test("failed attempt resets streak, same-day repair does not earn a day; mastered failure reopens", () => {
 let state = nextSentenceState(active(),true,"2026-11-01");
 state = nextSentenceState(state,false,"2026-11-02");
 state = nextSentenceState(state,true,"2026-11-02"); assert.equal(state.days.length,0);
 state = nextSentenceState(state,true,"2026-11-03"); assert.equal(state.days.length,1);
 assert.equal(nextSentenceState({...state,status:"mastered"},false,"2026-11-04").status,"active");
});
test("manual removal is not resurrected by automatic success or failure", () => {
 const removed: SentenceReviewState = {...active(),status:"removed"};
 assert.equal(nextSentenceState(removed,true,"2026-11-01"),removed);
 assert.equal(nextSentenceState(removed,false,"2026-11-01"),removed);
});

test("quick review retries misses once before unseen sentences and retains three-day rules", () => {
  const day = "2026-12-15";
  const failed = nextSentenceState(active(), false, day);
  const repaired = nextSentenceState(failed, true, day);
  const records: Record<string, SentenceReviewState> = {
    a: nextSentenceState(active(), true, day), b: failed, c: active(),
    d: { ...failed, status: "removed" }, e: { ...failed, status: "mastered" },
  };
  const plan = () => quickQueue(["a","c","b","b","d","e"], id => records[id]);
  const round = plan();
  assert.deepEqual(round.order, ["b","c"]);
  records.b = repaired;
  records.c = failed;
  assert.deepEqual(round.order, ["b","c"]);
  assert.deepEqual(plan().order, ["c"]);
  assert.deepEqual(repaired.days, []);
  assert.deepEqual(nextSentenceState(repaired,true,day).days, []);
});

test("only finished attempts add dots, independently of the three-day schedule", () => {
  const day = "2026-11-01";
  const flagged = nextSentenceState(active(), false, day);
  assert.equal(flagged.history, undefined);
  const miss = finishSentence(flagged, false, day, {0:["wrong","peek"], 2:["wrong"]});
  const repair = finishSentence(miss, true, day, {});
  const repeat = finishSentence(repair, true, day, {});
  assert.deepEqual(repeat.history, {recent:["wrong","correct","correct"], mistakes:1, streak:2});
  assert.deepEqual(repeat.days, []);
  const help = finishSentence(repeat, false, day, {1:["peek"]});
  assert.deepEqual(help.history, {recent:["wrong","correct","correct","help"], mistakes:1, streak:0});
  let current: SentenceReviewState = finishSentence(help, false, day, {1:["revised"]});
  for (let i=0; i<10; i++) current = finishSentence(current, true, day, {});
  assert.deepEqual(current.history, {recent:Array(8).fill("correct"), mistakes:2, streak:10});
  const removed = {...current, status:"removed" as const};
  assert.equal(finishSentence(removed, true, day, {}), removed);
});

test("restart in subtitle order, resume misses first, keep mastery and skip removals", () => {
  const ids = [0,1,2,3].map(i => "dictation-22-" + i);
  const read = (id: string): SentenceReviewState => ({
    ...active(), lastPassed: true, status: id === ids[0] ? "mastered" : id === ids[3] ? "removed" : "active",
  });
  const first = quickQueue(ids, read);
  assert.deepEqual(first.order, []);
  assert.deepEqual(first.eligible, ids.slice(0,3));
  const base = emptyProgress("test");
  const started = writeStudyRecords(base, roundKey("22"), 2, null);
  assert.deepEqual(started.ethanCards, base.ethanCards);
  const passed = writeStudyRecords(started, resultKey(ids[0]), quickResult(2,true), null);
  const missed = writeStudyRecords(started, resultKey(ids[2]), quickResult(2,false), null);
  const restored = sanitizeProgress({ ...base, studyRecords: mergeStudyRecords(passed.studyRecords, missed.studyRecords) }, "test");
  const get = (key:string) => readSharedStudyValue(restored,key,null);
  assert.equal(get(roundKey("22")),2);
  assert.equal(get(roundKey("23")),null);
  assert.deepEqual(quickQueue(ids, read, 2, get).order, [ids[2],ids[1]]);
  assert.deepEqual(quickQueue(ids, read, 2, () => quickResult(2,true)).order, []);
  assert.deepEqual(quickQueue(ids, read, 3, get).order, first.eligible);
});
