import {setManualKnown} from "../../store/wordStatus";
import {needsPractice} from "../../store/wordRegistry";
import {previewStatus} from "../../store/wordRegistry";
import {sameLesson,deepCandidates,skillRequest} from "./deepPreview";
import type {ReadingPreview} from "../reading/readingPreview";
import {test} from "node:test";
import assert from "node:assert/strict";
import type {WordRef} from "../../atlas/types";
import {emptyProgress,sanitizeProgress} from "../../store/store";
import {applyLearningEvent} from "../../store/learningEvents";
import {vocabularyItems} from "../vocabulary/vocabulary";
import {previewWindow,candidatesFor,confirmPreview} from "./preview";

const p=emptyProgress("test");
const lines=Array.from({length:18},(_,i)=>({id:"unit-"+i,progressIndex:100+i,start:i,end:i+1,
  group:"A",vocabulary:[],zh:"",en:"Cups cup dedication."}));
const words=new Map([["cup",{word:"cup",id:"cup-id"} as WordRef]]);
const rows=previewWindow(p,"2",lines,3,{3:"independent"});
const choices=candidatesFor("2",rows,words,{cups:"cup"});
const meanings=new Map([["personal:dedication","奉献"]]);

test("preview follows cursor, skips completed cues and deduplicates spelling variants",()=>{
  assert.equal(rows.length,14);
  assert.equal(rows[0].at,4);
  assert.equal(rows[0].index,104);
  assert.equal(choices.length,2);
  assert.equal(choices[0].count,28);
  assert.equal(choices[0].item.start,4);
  assert.equal(choices[0].item.index,104);
});

test("confirmed previews survive reload, share the vocabulary book and cannot be graduated by spelling",()=>{
  const next=confirmPreview(p,rows,choices,meanings);
  const saved=sanitizeProgress(next,"test");
  assert.deepEqual(saved.dailyWordQueue,["cup-id"]);
  assert.equal(saved.personal?.["personal:dedication"].meaning,"奉献");
  assert.equal(vocabularyItems(saved.studyRecords).length,2);
  assert.equal(previewWindow(saved,"2",lines,5,{})[0].seen,true);
  assert.equal(previewWindow(saved,"2",lines,5,{}).length,13);
  assert.equal(previewWindow(saved,"2",lines,14,{})[0].seen,true);
  assert.equal(previewWindow(saved,"3",lines,5,{})[0].seen,false);
  assert.equal(confirmPreview(saved,rows,choices,meanings),saved);
  const result=applyLearningEvent(saved,{type:"independent-words",wordIds:["cup-id","other"]}).progress;
  assert.deepEqual(result.contextKnown,["other"]);
  assert.deepEqual(result.days,{});
});

test("unselected words stay untouched and missing definitions remain in the course book",()=>{
  const saved=confirmPreview(p,rows,[choices[1]],new Map());
  assert.equal(vocabularyItems(saved.studyRecords).length,1);
  assert.ok(!saved.personal?.["personal:dedication"]);
  assert.deepEqual(saved.dailyWordQueue,[]);
  assert.deepEqual(saved.contextKnown,[]);
});

test("deep preview reuses only matching audio, transcript and timing",()=>{
  const track={collectionId:"ethan",trackId:"2"};
  const lesson={title:"test",author:"",source:"",lines};
  const chapter:ReadingPreview={id:"lesson-two",type:"audio",work:"Ethan",unit:"2",source:{label:"",coverage:""},
    paragraphs:lines.map(l=>l.en), audio:{collection:"ethan",track:"2",ranges:lines.map(({start,end})=>({start,end}))},
    words:[{term:"dedication",meaning:"奉献",occurrence:{paragraph:4,sentence:lines[4].en}}]};
  assert.ok(sameLesson(track,lesson,chapter));
  assert.ok(!sameLesson({...track,trackId:"1"},lesson,chapter));
  assert.ok(!sameLesson(track,lesson,{...chapter,paragraphs:lines.map(()=>"changed")}));
  assert.ok(!sameLesson(track,lesson,{...chapter,audio:{...chapter.audio!,ranges:lines.map(()=>null)}}));
  const items=deepCandidates("2",chapter,lines,words,{});
  assert.equal(items[0].item.index,104);
  const next=confirmPreview(p,[],items,meanings);
  assert.equal(vocabularyItems(next.studyRecords).length,1);
  assert.equal(previewWindow(next,"2",lines,4,{})[0].seen,false);
  assert.match(skillRequest(track,chapter.id),/lesson-two/);
});

test("quick previews hide known, in-progress and collected words without marking skipped tokens",()=>{
  const saved=confirmPreview(p,rows,choices,meanings);
  const state={...saved,ngslKnown:["known"],contextKnown:["spelled"]};
  assert.equal(previewStatus(state,"known"),"已掌握");
  assert.equal(previewStatus(state,"spelled"),"语境已会");
  assert.equal(previewStatus(state,"cup-id"),"已收录");
  assert.equal(previewStatus(state,"personal:dedication"),"已收录");
  assert.equal(previewStatus(state,"skipped"),null);
});

test("manual recognition works before enrollment and undo does not create a card or grade",()=>{
  for(const {id} of choices) {
    const known=sanitizeProgress(setManualKnown(p,[id],true),"test");
    assert.equal(previewStatus(known,id),"已掌握");
    assert.equal(needsPractice(known,id),false);
    const undone=setManualKnown(known,[id],false);
    assert.equal(previewStatus(undone,id),null);
    assert.deepEqual(undone.days,{});
    assert.deepEqual(undone.cards,{});
    assert.equal(undone.personal?.[id],undefined);
  }
});

test("preview stops at the passage boundary and carries over old ten-line markers",()=>{
  const split=lines.map((line,i)=>i<15?line:{...line,group:"B"});
  const saved=confirmPreview(p,rows.slice(0,10),choices,meanings);
  const range=previewWindow(saved,"2",split,4,{});
  assert.equal(range.length,11);
  assert.deepEqual(range.filter(row=>!row.seen).map(row=>row.at),[14]);
  assert.equal(previewWindow(saved,"2",split,14,{14:"independent"})[0].at,15);
});
