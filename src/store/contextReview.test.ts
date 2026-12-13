import {test} from "node:test";
import assert from "node:assert/strict";
import type {Atlas} from "../atlas/types";
import {cloze,questionsFor,submitPersonal} from "./contextReview";
import {buildSession} from "./session";
import {defaultSettings,emptyProgress,dayKey} from "./store";
import {Rating} from "./srs";

test("mask all exact words, respect apostrophes, phrases and compounds",()=>{
  assert.equal(cloze("Water at AT once.","at"),"Water ______ ______ once.");
  assert.equal(cloze("The cups and cupboard.","cup"),undefined);
  assert.equal(cloze("I can’t leave.","can't"),"I ______ leave.");
  assert.equal(cloze("Can’t re-enter.","enter"),undefined);
  assert.equal(cloze("We look  up words.","look up"),"We ______ words.");
  assert.equal(cloze("Hello!","hello"),undefined);
});

test("source selection and context grading share one personal memory",()=>{
  const atlas={byId:new Map(),words:[]} as unknown as Atlas;
  const id="personal:dedication";
  const p={...emptyProgress("test"),personal:{[id]:{term:"dedication",meaning:"奉献"}}};
  const source={word:"dedication",course:"1",sentence:"This takes dedication.",start:1,end:3,index:2,reason:"peek"};
  const questions=questionsFor(atlas,p,[id,id],new Map([[id,[source,source]]]));
  assert.equal(questions.size,1);
  assert.deepEqual(questions.get(id)?.range,{start:1,end:3});
  const session={...buildSession(atlas,p,defaultSettings),contexts:Object.fromEntries(questions)};
  const result=submitPersonal({...p,session},session,"Dedication",1000,true,0.9);
  assert.equal(result.session?.graded[id],Rating.Hard);
  assert.equal(result.days[dayKey()].r,1);
  assert.equal(result.personal?.[id].card?.reps,1);
  assert.equal(submitPersonal(result,result.session!,"wrong",1000,false,0.9),result);
  assert.equal(submitPersonal({...p,session},session,"",1000,false,0.9).session?.graded[id],Rating.Again);
});

test("atlas reading sources keep the unit and skip unmatched forms",()=>{
  const atlas={byId:new Map([["cup",{word:"cup",zh:"杯子"}]])} as unknown as Atlas;
  const p={...emptyProgress("test"),readingSources:{
    first:{id:"cup",unit:"a",sentence:"Two cups."},
    second:{id:"cup",unit:"b",sentence:"A cup of tea."}
  }};
  const result=questionsFor(atlas,p,["cup"],new Map()).get("cup");
  assert.equal(result?.unit,"b");
  assert.equal(result?.prompt,"A ______ of tea.");
});
