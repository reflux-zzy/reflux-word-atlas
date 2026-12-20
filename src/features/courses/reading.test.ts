import assert from "node:assert/strict";
import { test } from "node:test";
import { emptyProgress, sanitizeProgress } from "../../store/store";
import { playingSentence, sentenceBookmarked, toggleSentenceBookmark } from "./reading";

const first = { id: '["a"]', cueIds: ["a"], start: 1, end: 2, en: "Hello", zh: "", group: "one", vocabulary: [] };
const second = { ...first, id: '["b"]', cueIds: ["b"], start: 3, end: 4 };

test("playback follows cue boundaries without marking gaps or past the end", () => {
  for (const [time, index] of [[0, -1], [1, 0], [1.99, 0], [2, -1], [3, 1], [4, -1]]) {
    assert.equal(playingSentence([first, second], time), index);
  }
});

test("sentence bookmarks survive backup validation and stay separate from review and other tracks", () => {
  const initial = emptyProgress("test");
  const saved = toggleSentenceBookmark(initial, "1", first);
  assert.ok(sentenceBookmarked(saved, "1", first));
  assert.ok(!sentenceBookmarked(saved, "2", first));
  assert.equal(saved.ethanCards, initial.ethanCards);
  assert.equal(saved.cards, initial.cards);
  const restored = sanitizeProgress(JSON.parse(JSON.stringify(saved)), "test");
  assert.ok(sentenceBookmarked(restored, "1", first));
  assert.ok(!sentenceBookmarked(toggleSentenceBookmark(restored, "1", first), "1", first));
  assert.deepEqual(sanitizeProgress({ ...saved, courseBookmarks: { "bad/id": ["x"], "1": [null, first.id, first.id] } }, "test").courseBookmarks, { "1": [first.id] });
});

test("regrouping retains bookmarks through source cue identities", () => {
  const saved = toggleSentenceBookmark(emptyProgress("test"), "1", first);
  saved.courseUnits["1"] = [{ id: first.id, cueIds: first.cueIds, progressIndex: 0 }];
  const merged = { ...first, id: '["a","b"]', cueIds: ["a", "b"], end: 4 };
  assert.ok(sentenceBookmarked(saved, "1", merged));
  assert.ok(!sentenceBookmarked(toggleSentenceBookmark(saved, "1", merged), "1", merged));
});
