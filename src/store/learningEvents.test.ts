import assert from "node:assert/strict";
import { test } from "node:test";
import { emptyProgress } from "./store";
import { independentWords, applyLearningEvent, backfillCourseWords, toggleCourseReview } from "./learningEvents";
import { wordStatus } from "./wordStatus";
import { dueIds } from "./session";

test("legacy enrollment backfill is idempotent and preserves manual mastery and existing schedules", () => {
  const enrolled = toggleCourseReview(emptyProgress("test"), "routine", "routine").progress;
  const initial = { ...enrolled, ngslKnown: ["known"], contextKnown: ["foam"] };
  const result = backfillCourseWords(initial, ["routine", "known", "foam", "new", "new"]);
  assert.equal(result.cards.routine, initial.cards.routine);
  assert.equal(wordStatus(result, "known"), "已掌握");
  assert.equal(wordStatus(result, "foam"), "语境已会");
  assert.equal(wordStatus(result, "new"), "学习中");
  assert.equal(backfillCourseWords(result, ["routine", "known", "foam", "new"]), result);
  assert.equal(initial.contextKnown.includes("foam"), true);
});

test("help puts a word into learning once and can omit sentence scheduling during review", () => {
  const initial = emptyProgress("test");
  const first = applyLearningEvent(initial, { type: "word-help", wordId: "fluff", sentenceId: "dictation-1-0" });
  assert.equal(first.reviewId, "dictation-1-0");
  const second = applyLearningEvent(first.progress, { type: "word-help", wordId: "fluff" });
  assert.equal(wordStatus(second.progress, "fluff"), "学习中");
  assert.ok(dueIds(second.progress).includes("fluff"));
  assert.equal(second.progress, first.progress);
  assert.equal(second.reviewId, undefined);
  assert.deepEqual(initial.dailyWordQueue, []);
});

test("manual word review enrollment enters learning while removal preserves the word schedule", () => {
  const initial = { ...emptyProgress("test"), ngslKnown: ["cat"], contextKnown: ["cat"] };
  const added = toggleCourseReview(initial, "episode-1-0-cat", "cat");
  assert.equal(added.added, true);
  assert.equal(wordStatus(added.progress, "cat"), "学习中");
  assert.ok(dueIds(added.progress).includes("cat"));
  const removed = toggleCourseReview(added.progress, "episode-1-0-cat", "cat");
  assert.equal(removed.added, false);
  assert.equal(Object.hasOwn(removed.progress.ethanCards, "episode-1-0-cat"), false);
  assert.equal(removed.progress.cards.cat, added.progress.cards.cat);
  assert.equal(wordStatus(removed.progress, "cat"), "学习中");
  const unknown = toggleCourseReview(initial, "mattress");
  assert.equal(unknown.progress.cards, initial.cards);
  assert.ok(Object.hasOwn(unknown.progress.ethanCards, "mattress"));
});

test("help and confirmed spelling mistakes override contextual or manual mastery", () => {
  for (const type of ["word-help", "word-missed"] as const) {
    const initial = { ...emptyProgress("test"), contextKnown: ["cat"], ngslKnown: ["cat"] };
    const result = applyLearningEvent(initial, { type, wordId: "cat", sentenceId: "dictation-1-0" });
    assert.equal(wordStatus(result.progress, "cat"), "学习中");
    assert.deepEqual(result.progress.contextKnown, []);
    assert.deepEqual(result.progress.ngslKnown, []);
    assert.ok(dueIds(result.progress).includes("cat"));
    assert.equal(result.reviewId, "dictation-1-0");
    assert.equal(applyLearningEvent(result.progress, { type: "sentence-completed", clean: false, wordIds: ["cat"] }).progress, result.progress);
  }
});

test("only clean completion awards context status and fifth replay requests review", () => {
  const initial = emptyProgress("test");
  assert.equal(applyLearningEvent(initial, { type: "sentence-completed", clean: false, wordIds: ["cat"] }).progress, initial);
  assert.deepEqual(applyLearningEvent(initial, { type: "sentence-completed", clean: true, wordIds: ["cat", "cat"] }).progress.contextKnown, ["cat"]);
  for (const count of [1, 4, 5, 6]) {
    assert.equal(applyLearningEvent(initial, { type: "sentence-replayed", sentenceId: "dictation-1-0", count, queued: false }).reviewId,
      count === 5 ? "dictation-1-0" : undefined);
  }
  assert.equal(applyLearningEvent(initial, { type: "sentence-replayed", sentenceId: "dictation-1-0", count: 5, queued: true }).reviewId, undefined);
});

test("passing a sentence does not exclude enrolled words from their daily FSRS reviews", () => {
  const enrolled = toggleCourseReview(emptyProgress("test"), "episode-1-0-cat", "cat").progress;
  const result = applyLearningEvent(enrolled, { type: "sentence-completed", clean: true, wordIds: ["cat", "dog"] });
  assert.equal(wordStatus(result.progress, "cat"), "学习中");
  assert.ok(dueIds(result.progress).includes("cat"));
  assert.equal(result.progress.contextKnown.includes("cat"), false);
  assert.equal(result.progress.contextKnown.includes("dog"), true);
  assert.equal(result.progress.cards.cat, enrolled.cards.cat);
});

test("independent slots light up once, excluding repeated mistakes, without new cards or daily credits", () => {
  const slots = ["cat", "dog", "cat", "fish", undefined, "dog"];
  const ids = independentWords(slots, { 2: ["wrong"], 3: ["peek"] }, false);
  assert.deepEqual(ids, ["dog"]);
  assert.deepEqual(independentWords(slots, {}, true), []);
  const initial = emptyProgress("test");
  const p = applyLearningEvent(initial, { type: "independent-words", wordIds: ids }).progress;
  assert.deepEqual(p.contextKnown, ["dog"]);
  assert.deepEqual(p.days, {});
  assert.deepEqual(p.cards, {});
  assert.deepEqual(dueIds(p), []);
});
