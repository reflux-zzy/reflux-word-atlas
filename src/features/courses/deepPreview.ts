import type { ReadingPreview } from "../reading/readingPreview";
import type { CourseLesson } from "./model";
import type { CourseReference } from "./sourceAdapter";
import type { StudySentence } from "./sentenceStudy";
import type { WordRef } from "../../atlas/types";
import { spellingWord } from "../dictation/ethanSpelling";
import { sentenceIndex } from "./identity";
import { personalId } from "../../store/wordRegistry";
import type { Candidate } from "./preview";

type Track = Pick<CourseReference,"collectionId"|"trackId">;

export function sameTrack(ref:Track,audio?:Track) {
  return !!audio && audio.collectionId===ref.collectionId && audio.trackId===ref.trackId;
}

export function sameLesson(ref:Track, lesson:CourseLesson, chapter:ReadingPreview) {
  const {audio,paragraphs}=chapter;
  return !!audio && audio.collection===ref.collectionId && audio.track===ref.trackId &&
    paragraphs?.length===lesson.lines.length && audio.ranges?.length===lesson.lines.length &&
    lesson.lines.every((line,i)=>paragraphs[i]?.trim()===line.en.trim() &&
      audio.ranges[i]?.start===line.start && audio.ranges[i]?.end===line.end);
}

export function deepCandidates(course:string, chapter:ReadingPreview, sentences:StudySentence[],
  words:ReadonlyMap<string,WordRef>, wordmap:Readonly<Record<string,string>>) {
  const result=new Map<string,Candidate>();
  for(const word of chapter.words) {
    if(!word.occurrence || !word.meaning || !/^[a-z][a-z '’\-]{0,79}$/i.test(word.term)) continue;
    const range=chapter.audio?.ranges[word.occurrence.paragraph];
    if(!range) continue;
    const at=sentences.findIndex(s=>s.start<=range.start && s.end>=range.end);
    if(at<0) continue;
    const source=sentences[at];
    const ref=spellingWord(word.term.toLowerCase(),words,wordmap);
    const id=ref?.id ?? personalId(word.term);
    if(result.has(id)) continue;
    result.set(id,{id,ref,count:1,detail:word,item:{
      word:ref?.word ?? word.term,wordId:ref?.id,course,reason:"preview",
      index:sentenceIndex(source,at),sentence:source.en,start:source.start,end:source.end,
    }});
  }
  return [...result.values()];
}

export function skillRequest(ref:Track,existing?:string) {
  return [
    "请使用 word-atlas-preview 处理词光本地已导入课程。",
    "音轨标识 "+JSON.stringify({collection:ref.collectionId,track:ref.trackId}),
    existing ? "复用清单 ID "+existing+"，只补齐缺失或因字幕变化而失效的内容。" :
      "先按集合和音轨查找已有精读，已有完整版本直接复用。",
    "请覆盖整集，保留每条字幕及原声时间，提取语境词义和短语，附好句赏析，导入词光并返回链接。不改变听写进度。"
  ].join("\n");
}
