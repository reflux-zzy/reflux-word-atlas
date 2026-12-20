import assert from "node:assert/strict";
import { test } from "node:test";
import { emptyProgress } from "./store";
import { learningWordIds, masteredCount, matchesStatus, setWordStatus, wordStatus, wordStatuses } from "./wordStatus";
import { dueIds } from "./session";

test("moving a contextual word to learning makes it due and survives repeated clicks", () => {
  const initial = { ...emptyProgress("test"), contextKnown: ["fluff", "cat"] };
  const learning = setWordStatus(initial, "fluff", "学习中", 100000);
  assert.equal(wordStatus(learning, "fluff"), "学习中");
  assert.deepEqual(dueIds(learning, 100000), ["fluff"]);
  assert.deepEqual(learning.contextKnown, ["cat"]);
  assert.equal(setWordStatus(learning, "fluff", "学习中", 200000), learning);
  assert.deepEqual(initial.contextKnown, ["fluff", "cat"]);
});

test("manual mastery excludes daily review and returning to learning preserves history", () => {
  const learning = setWordStatus(emptyProgress("test"), "fluff", "学习中", 100000);
  const mastered = setWordStatus(learning, "fluff", "已掌握", 200000);
  assert.equal(wordStatus(mastered, "fluff"), "已掌握");
  assert.deepEqual(dueIds(mastered, 200000), []);
  assert.equal(mastered.cards.fluff, learning.cards.fluff);
  const again = setWordStatus(mastered, "fluff", "学习中", 300000);
  assert.equal(wordStatus(again, "fluff"), "学习中");
  assert.deepEqual(dueIds(again, 300000), ["fluff"]);
  assert.equal(again.cards.fluff.seen, learning.cards.fluff.seen);
  assert.ok(again.cards.fluff.reps > learning.cards.fluff.reps);
});

test("atlas filters, reading marks and counts agree when sources overlap", () => {
  const p = setWordStatus(emptyProgress("test"), "cat", "学习中", 100000);
  const progress = { ...p, contextKnown: ["cat", "dog"], ngslKnown: ["dog", "dog"] };
  const saved = new Set(["cat"]);
  const states = wordStatuses(progress);
  assert.equal(matchesStatus("语境已会", "cat", states, saved), true);
  assert.equal(matchesStatus("收藏", "cat", states, saved), true);
  assert.equal(matchesStatus("已掌握", "dog", states, saved), true);
  assert.equal(matchesStatus("未学", "fish", states, saved), true);
  assert.equal(masteredCount(progress), 1);
  assert.deepEqual([...learningWordIds(progress)], []);
  assert.deepEqual([...learningWordIds(p)], ["cat"]);
});
