import { canSelectForPractice, needsPractice, personalId, resolveWordId } from "./wordRegistry";
import assert from "node:assert/strict";
import { test } from "node:test";
import { courseUnit, reviewReturn, enterReading, leaveReading, reconcile } from "./readingSessions";
import { defaultSettings, emptyProgress, sanitizeProgress, store, type ActiveSession } from "./store";
import { setManualKnown } from "./wordStatus";
import { gradePersonal, stepBreakdown, advance, previousStep, gradeFor } from "./session";
import { mergeProgressBackups, parseProgressBackup } from "./mergeBackup";
import { Rating, review } from "./srs";

const daily: ActiveSession = {
  id: "daily",
  started: 10,
  steps: [
    { id: "a", kind: "intro" },
    { id: "a", kind: "spell" },
    { id: "b", kind: "intro" },
  ],
  index: 1,
  graded: {},
  newIds: ["a", "b"],
  reviewIds: [],
  draft: { index: 1, seconds: 15, hints: 1, value: "ap" },
};
const chapter = { ...daily, id: "reading", readingUnit: "chapter" };
const initial = { ...emptyProgress("test"), session: daily };

test("reading survives local reload, restores daily and keeps chapter positions independent", () => {
  const active = enterReading(initial, chapter);
  const restored = leaveReading(sanitizeProgress(JSON.parse(JSON.stringify(active)), "test"));
  assert.deepEqual(restored.session, daily);
  const second = leaveReading(enterReading(restored, { ...chapter, readingUnit: "two" }));
  assert.deepEqual(second.pausedReading?.["unit:chapter"], chapter);
  assert.equal(second.pausedReading?.["unit:two"].index, 1);
});

test("reading answers remove duplicated daily steps without discarding unrelated work", () => {
  const p = { ...enterReading(initial, chapter), cards: { a: review(undefined, Rating.Good, 100) } };
  const restored = leaveReading(p);
  assert.equal(restored.session?.steps[1].id, "b");
  assert.equal(restored.session?.draft, undefined);
  assert.equal(needsPractice(p, "a", 101), false);
  assert.equal(needsPractice({ ...p, contextKnown: ["b"] }, "b"), false);
  assert.equal(reconcile(daily, { ...p, ngslKnown: ["b"] }), undefined);
});

test("back and forward preserve the unfinished spelling attempt and previous grade", () => {
  Object.assign(globalThis, {
    window: {
      clearTimeout() {},
      setTimeout() {
        return 0;
      },
    },
  });
  const first = { correct: true, value: "a" };
  store.progress(() => ({ ...initial, session: { ...daily, answers: { 0: first } } }));
  previousStep();
  assert.deepEqual(store.get().progress.session?.pending, first);
  advance(30);
  const s = store.get().progress.session!;
  assert.equal(s.index, 1);
  assert.equal(s.pending, undefined);
  assert.deepEqual(s.draft, { ...daily.draft, revisited: true });
  assert.equal(gradeFor("spell", true, s.draft!.seconds * 1000, !!s.draft!.hints), Rating.Hard);
  assert.deepEqual(store.get().progress.days, {});
});

test("personal FSRS entries normalize terms, merge and exclude paused sessions from backup", () => {
  const id = personalId(" Take   Off ");
  assert.equal(id, personalId("take off"));
  const backup = (rating: Rating.Good | Rating.Again) =>
    parseProgressBackup(
      JSON.stringify({
        app: "word-atlas",
        version: 2,
        exported: new Date().toISOString(),
        settings: defaultSettings,
        progress: {
          ...enterReading(initial, chapter),
          personal: { [id]: { term: "take off", meaning: "起飞", card: review(undefined, rating, 1700000000000 + rating) } },
        },
      }),
    );
  const left = backup(Rating.Good);
  assert.equal(left.progress.pausedDaily, undefined);
  assert.equal(left.progress.session, null);
  const merged = mergeProgressBackups(left, backup(Rating.Again));
  assert.equal(merged.progress.personal?.[id].card?.reps, 2);
});

test("preview and manual addition resolve the same identity and personal due date", () => {
  const index = new Map([["take off", { id: "atlas-1" }]]);
  assert.equal(resolveWordId(index, " TAKE  Off "), "atlas-1");
  const id = resolveWordId(index, "take out");
  assert.equal(id, personalId("Take Out"));
  const card = review(undefined, Rating.Good, 100);
  const p = { ...initial, personal: { [id]: { term: "take out", meaning: "取出", card } } };
  assert.equal(needsPractice(p, id, card.due - 1), false);
  assert.equal(needsPractice(p, id, card.due), true);
});

test("manual mastery skips pending daily questions and keeps unrelated drafts", () => {
  const next = setManualKnown(initial, ["a"], true);
  assert.equal(next.session?.steps[1].id, "b");
  assert.deepEqual(next.session?.newIds, ["b"]);
  assert.equal(next.session?.draft, undefined);
  assert.equal(setManualKnown(initial, ["b"], true).session?.draft, daily.draft);
  assert.equal(setManualKnown(next, ["b"], true).session, null);
});

test("course rounds survive reload, pause and completion without replacing daily drafts", () => {
  const unit = courseUnit("my/books", "8");
  const round = { ...chapter, readingUnit: unit };
  const active = enterReading(initial, round);
  const paused = leaveReading(sanitizeProgress(JSON.parse(JSON.stringify(active)), "test"));
  assert.deepEqual(paused.session, daily);
  const saved = paused.pausedReading!["unit:" + unit];
  assert.deepEqual(saved, round);
  assert.notEqual(unit, courseUnit("my/books", "all"));
  assert.notEqual(unit, courseUnit("ethan", "8"));
  assert.deepEqual(reviewReturn(unit), { page: "ethan-lesson", library: "my/books", vocabulary: "8" });
  const done = leaveReading(enterReading(paused, { ...saved, finished: 100 }));
  assert.deepEqual(done.session, daily);
  assert.equal(done.pausedReading?.["unit:" + unit], undefined);
});

test("summary counts personal assessments once and distinguishes previews and retries", () => {
  const session: ActiveSession = { ...daily, steps: [
    {kind:"intro",id:"a"}, {kind:"spell",id:"a"},
    {kind:"reading-card",id:"personal:b",assess:true,word:{term:"b",meaning:"乙"}},
    {kind:"meaning",id:"a",retry:true},
  ] };
  assert.deepEqual(stepBreakdown(session),{previews:1,first:2,retries:1,personal:1});
});

test("selecting a future personal word allows rehearsal without rescheduling", () => {
  const id = personalId("cleanser"), p = emptyProgress("test");
  const card = review(undefined, Rating.Good, 100, 0.9);
  const item = { term:"cleanser", meaning:"清洁剂", card };
  p.personal = { [id]: item };
  p.session = {...daily, started:200, readingUnit:courseUnit("demo","1"), steps:[
    {kind:"reading-card", id, word:item, assess:true}
  ], index:0, reviewIds:[id], newIds:[]};
  assert.equal(needsPractice(p,id,200),false);
  assert.equal(canSelectForPractice(p,id),true);
  assert.ok(reconcile(p.session,p));
  const result = gradePersonal(p,id,Rating.Again,0.9,300);
  assert.equal(result.session?.graded[id],Rating.Again);
  assert.equal(result.personal?.[id].card,card);
  assert.equal(canSelectForPractice(setManualKnown(p,[id],true),id),false);
});
