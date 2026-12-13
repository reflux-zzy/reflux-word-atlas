import type { WordRef } from "../../atlas/types";
import type { Progress } from "../../store/store";
import { readSharedStudyValue, writeStudyRecords } from "../../store/studyRecords";
import { personalId } from "../../store/wordRegistry";
import { wordStatus } from "../../store/session";
import { enroll } from "../collectWords";
import { vocabularyKey, type VocabularyItem } from "../vocabulary";
import { spellSlots, spellingWord } from "../ngsl/ethanSpelling";
import type { StudySentence } from "../ngsl/sentenceStudy";
import { sentenceIndex } from "./identity";

export type Candidate = { detail?:import("../readingPreview").PreviewWord; id:string; item:VocabularyItem; ref?:WordRef; count:number };
const marker = (course:string,index:number) => "word-atlas:course-preview:"+course+":"+index;

export function previewWindow(p:Progress, course:string, sentences:StudySentence[], position:number,
  completed:Partial<Record<number,string>>) {
  const rows: {sentence:StudySentence;index:number;at:number;key:string;identity:string;seen:boolean}[] = [];
  for(let i=position;i<sentences.length && rows.length<10;i++) {
    if(completed[i]) continue;
    const sentence=sentences[i];
    const index=sentenceIndex(sentence,i);
    const key=marker(course,index);
    const identity=sentence.id ?? "legacy-"+index;
    const seen=readSharedStudyValue(p,key,null)===identity;
    if(rows.length && rows[0].seen!==seen) break;
    rows.push({sentence,index,at:i,key,identity,seen});
  }
  return rows;
}

export function candidatesFor(course:string,rows:ReturnType<typeof previewWindow>,
  words:ReadonlyMap<string,WordRef>,wordmap:Readonly<Record<string,string>>) {
  const candidates=new Map<string,Candidate>();
  for(const {sentence,index,at} of rows) {
    for(const slot of spellSlots(sentence,course,at)) {
      const ref=spellingWord(slot.key,words,wordmap);
      const word=ref?.word ?? wordmap[slot.key] ?? slot.key;
      if(typeof word!=="string" || !/^[a-z][a-z '’\-]{0,79}$/i.test(word)) continue;
      const id=ref?.id ?? personalId(word);
      const old=candidates.get(id);
      if(old) { old.count++; continue; }
      candidates.set(id,{id,ref,count:1,item:{course,index,word,wordId:ref?.id,reason:"preview",
        sentence:sentence.en,start:sentence.start,end:sentence.end}});
    }
  }
  return [...candidates.values()];
}

export function previewStatus(p:Progress,id:string) {
  return wordStatus(p,id) ?? (p.personal?.[id]?.paused ? "已暂停" :
    p.personal?.[id] || p.dailyWordQueue.includes(id) ? "已收录" : null);
}

export function confirmPreview(p:Progress,rows:ReturnType<typeof previewWindow>,
  choices:Candidate[],meanings:Map<string,string>) {
  let next=p;
  for(const {id,item} of choices) {
    const key=vocabularyKey(item);
    const existing=readSharedStudyValue(next,key,null) as VocabularyItem | null;
    if(!existing || existing.removed) next=writeStudyRecords(next,key,item,existing);
    if(!previewStatus(next,id)) next=enroll(next,item,meanings.get(id) ?? "");
  }
  for(const row of rows) {
    if(!row.seen) next=writeStudyRecords(next,row.key,row.identity,null);
  }
  return next;
}
