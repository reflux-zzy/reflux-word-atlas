import assert from "node:assert/strict";
import { test } from "node:test";
import { cumulativeStudyStats, recordIssues, studyTime, summarizeStudyStats, type StudyStats } from "./studyStatsModel";

test("repeated hints merge per sentence slot without losing previous mistakes", () => {
  const initial: StudyStats = { seconds: 0, completed: {}, flags: {}, replays: 0 };
  const first = recordIssues(initial, 10, { 0: ["peek", "wrong"] });
  const repeated = recordIssues(first, 10, { 0: ["peek", "lookup"], 1: ["peek"] });
  const nextSentence = recordIssues(repeated, 11, { 0: ["peek"] });
  assert.deepEqual(nextSentence.flags, {
    "10:0": ["peek", "wrong", "lookup"], "10:1": ["peek"], "11:0": ["peek"],
  });
  assert.deepEqual(initial.flags, {});
  assert.deepEqual(first.flags, { "10:0": ["peek", "wrong"] });
});

test("study duration formats fractional seconds and long sessions", () => {
  assert.equal(studyTime(0), "00:00");
  assert.equal(studyTime(65.9), "01:05");
  assert.equal(studyTime(3601), "60:01");
});

test("summary keeps independent completion and overlapping help categories separate", () => {
  const stats: StudyStats = {
    seconds: 65, replays: 3,
    completed: { 1: { independent: true, words: 5 }, 2: { independent: false, words: 7 } },
    flags: { "2:0": ["peek", "lookup", "wrong"], "2:1": ["peek"] },
  };
  assert.deepEqual(summarizeStudyStats(stats), {
    completed: 2, independent: 1, words: 12, peeked: 2, lookedUp: 1, mistaken: 1, revised: 0,
  });
});

test("ordinary practice and review accumulate separate paragraph statistics without resetting totals", () => {
 const a: StudyStats={seconds:20,replays:1,completed:{0:{independent:true,words:3}},flags:{"0:0":["peek"]}};
 const b: StudyStats={seconds:30,replays:2,completed:{4:{independent:false,words:5}},flags:{"4:1":["wrong"]}};
 const total=cumulativeStudyStats([a,b]);
 assert.equal(total.seconds,50);assert.equal(total.replays,3);
 assert.equal(summarizeStudyStats(total).completed,2);assert.equal(summarizeStudyStats(total).words,8);
 assert.equal(summarizeStudyStats(a).completed,1);
});
