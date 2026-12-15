import { review } from "./srs";
import {test} from "node:test";
import assert from "node:assert/strict";
import type {Atlas} from "../atlas/types";
import {mixContexts,cloze,questionsFor,submitPersonal} from "./contextReview";
import {buildSession} from "./session";
import {sanitizeProgress,defaultSettings,emptyProgress,dayKey} from "./store";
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

test("mixed reviews vary the format only for due words and survive reload",()=>{
  const atlas={byId:new Map(),words:[]} as unknown as Atlas;
  const id="personal:dedication";
  const entry={term:"dedication",meaning:"奉献",sentence:"This takes dedication."};
  const card={...review(undefined,Rating.Good,1),due:1};
  const p={...emptyProgress("test"),personal:{[id]:{...entry,card}}};
  const base=buildSession(atlas,p,defaultSettings);
  const rounds=Array.from({length:40},(_,i)=>mixContexts({...base,id:"round"+i},atlas,p,new Map()));
  assert.ok(rounds.some(s=>!s.contexts));
  const mixed=rounds.find(s=>s.contexts?.[id]?.sentence)!;
  assert.equal(mixed.contexts?.[id].prompt,"This takes ______.");
  assert.deepEqual(mixed.steps,base.steps);
  assert.deepEqual(sanitizeProgress({...p,session:mixed},"test").session?.contexts,mixed.contexts);
  const plain={...base,id:mixed.id};
  assert.equal(mixContexts(plain,atlas,{...p,personal:{[id]:{...entry,card:{...card,due:base.started+1}}}},new Map()),plain);
  const standalone=mixContexts(plain,atlas,{...p,personal:{[id]:{...entry,card,sentence:"No match."}}},new Map());
  assert.equal(standalone.contexts?.[id].mode,"spell");
  assert.equal(mixContexts(plain,atlas,p,new Map(),false).contexts,undefined);
  const graded=submitPersonal({...p,session:standalone},standalone,"dedication",8000,false,0.9);
  assert.equal(graded.personal?.[id].card?.reps,card.reps+1);
  assert.equal(submitPersonal(graded,standalone,"dedication",8000,false,0.9),graded);
  const fresh={...p,personal:{[id]:entry}};
  assert.equal(mixContexts({...buildSession(atlas,fresh,defaultSettings),id:mixed.id},atlas,fresh,new Map()).contexts,undefined);
});

test("listening choices are stable, unique and grade only the due personal card",()=>{
  const id="personal:dedication";
  const atlas={words:["education","decision","decision","community","DEdication"].map(word=>({word})),byId:new Map()} as unknown as Atlas;
  const card={...review(undefined,Rating.Good,1),due:1};
  const p={...emptyProgress("test"),personal:{[id]:{term:"dedication",meaning:"奉献",card}}};
  const base=buildSession(atlas,p,defaultSettings,{ids:[id]});
  const listen=Array.from({length:100},(_,i)=>mixContexts({...base,id:"r"+i},atlas,p,new Map(),false))
    .find(round=>round.contexts?.[id]?.mode==="listen")!;
  const options=listen.contexts![id].choices!;
  assert.equal(new Set(options).size,4);
  assert.ok(options.includes("dedication"));
  assert.deepEqual(sanitizeProgress(JSON.parse(JSON.stringify({...p,session:listen})),"test").session?.contexts,listen.contexts);
  const first=submitPersonal({...p,session:listen},listen,"dedication",1400,false,0.9);
  assert.equal(first.session?.graded[id],Rating.Good);
  assert.equal(first.personal?.[id].card?.reps,card.reps+1);
  assert.equal(submitPersonal(first,first.session!,"decision",2000,false,0.9),first);
  const wrong=submitPersonal({...p,session:listen},listen,"decision",1400,false,0.9);
  assert.equal(wrong.session?.graded[id],Rating.Again);
});

test("excluded cloze terms survive reload and leave other words in the same sentence available",()=>{
  const atlas={byId:new Map([["a",{word:"And"}],["b",{word:"in"}]]),words:[]} as unknown as Atlas;
  const sentence="and we live in English";
  const p=sanitizeProgress({...emptyProgress("test"),excludedClozeTerms:["and"],
    readingSources:{"source:a":{id:"a",unit:"test",sentence},"source:b":{id:"b",unit:"test",sentence}}},"test");
  const ids=["a","b"];
  assert.deepEqual([...questionsFor(atlas,p,ids,new Map()).keys()],["b"]);
  assert.equal(questionsFor(atlas,{...p,excludedClozeTerms:[]},ids,new Map()).size,2);
});
