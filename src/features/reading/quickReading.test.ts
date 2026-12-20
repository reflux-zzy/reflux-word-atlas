import assert from "node:assert/strict";
import {test} from "node:test";
import type {WordRef} from "../../atlas/types";
import {quickReading} from "./quickReading";

test("quick reading links unique words to the first occurrence without guessing meanings",()=>{
  const index=new Map([["cup",{word:"cup",id:"cup",zh:"杯子"} as WordRef]]);
  const result=quickReading(["A cup.","Cup! Twice-over."],index,text=>[text]);
  assert.deepEqual(result.map(w=>w.term),["a","cup","twice-over"]);
  assert.equal(result[1].meaning,"杯子");
  assert.equal(result[1].occurrence?.paragraph,0);
  assert.equal(result[2].occurrence?.sentence,"Cup! Twice-over.");
  assert.equal(result[2].meaning,"");
});
