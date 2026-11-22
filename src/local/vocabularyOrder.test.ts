import assert from "node:assert/strict";
import { test } from "node:test";
import { vocabularyMetrics } from "./vocabularyOrder";
test("vocabulary frequency counts subtitle occurrences and inflections, preserving course order", () => {
  const units = [{course:"1",text:"A leg and two legs near the room temperature sensor.",start:2},{course:"2",text:"The cup and leg.",start:0}];
  const m = vocabularyMetrics(units,["leg","cup","room temperature"],{legs:"leg"});
  assert.equal(m.get("leg")!.count,3);
  assert.equal(m.get("cup")!.count,1);
  assert.equal(m.get("room temperature")!.count,1);
  assert.ok(m.get("leg")!.first < m.get("cup")!.first);
  assert.equal(vocabularyMetrics(units,["rain"]).get("rain")!.count,0);
});
