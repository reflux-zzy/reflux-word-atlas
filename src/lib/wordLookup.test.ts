import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveWord } from "./wordLookup";

test("shared lookup prefers exact words, supports explicit mappings and inflections", () => {
  const words = new Map([["cat", "cat-id"], ["see", "see-id"], ["saw", "saw-id"]]);
  assert.equal(resolveWord("CATS", words), "cat-id");
  assert.equal(resolveWord("saw", words), "saw-id");
  assert.equal(resolveWord("custom", words, { custom: "cat" }), "cat-id");
  assert.equal(resolveWord("unlistedword", words), undefined);
});
