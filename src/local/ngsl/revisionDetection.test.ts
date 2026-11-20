import assert from "node:assert/strict";
import { test } from "node:test";
import { emptyRevisionTrial, observeRevision } from "./revisionDetection";

const run = (values: string[]) => values.reduce((state, value) => observeRevision(state, value, "swing"), emptyRevisionTrial());
test("continuous backspace only discards one full candidate; short edits do not count", () => {
  assert.equal(run(["s", "sw", "swx", "sw", "swing"]).discarded.size, 0);
  assert.equal(run(["swinxy", "swinx", "swin", "swi", "sw", "swing"]).discarded.size, 1);
});
test("two different discarded candidates trigger detection and repeated same spelling does not", () => {
  assert.equal(run(["swinx", "", "swong", "swing"]).discarded.size, 2);
  assert.equal(run(["swinx", "", "swinx", "", "swing"]).discarded.size, 1);
  assert.equal(run(["swinx", "swong"]).discarded.size, 1);
});
test("candidate tracking is immutable and normalizes case", () => {
  const initial = emptyRevisionTrial();
  const first = observeRevision(initial, "SWINX", "swing");
  const second = observeRevision(first, "swing", "swing");
  assert.equal(initial.value, "");
  assert.equal(first.discarded.size, 0);
  assert.deepEqual([...second.discarded], ["swinx"]);
});
