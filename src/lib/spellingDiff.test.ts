import assert from "node:assert/strict";
import test from "node:test";
import { spellingDiff } from "./spellingDiff";

test("align spelling mistakes without marking the remaining letters wrong", () => {
  const errors = (word: string) => spellingDiff(word, "cable").filter(p => p.typed !== p.expected);
  assert.deepEqual(errors("Cable"), []);
  assert.deepEqual(errors("cale"), [{ typed: "", expected: "b" }]);
  assert.deepEqual(errors("caxble"), [{ typed: "x", expected: "" }]);
  assert.deepEqual(errors("coble"), [{ typed: "o", expected: "a" }]);
});
