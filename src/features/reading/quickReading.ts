import type { WordRef } from "../../atlas/types";
import { resolveWord } from "../../lib/wordLookup";
import { termKey, type PreviewWord } from "./readingPreview";

export function quickReading(paragraphs:string[], index:ReadonlyMap<string,WordRef>,
  split:(text:string)=>string[]) {
  const result=new Map<string,PreviewWord>();
  paragraphs.forEach((text,paragraph)=>{
    for(const line of split(text)) {
      for(const raw of line.match(/[a-z]+(?:['’-][a-z]+)*/gi) ?? []) {
        const key=termKey(raw);
        if(key.length>80) continue;
        const ref=resolveWord(key,index);
        const term=ref?.word ?? key;
        const id=ref?.id ?? "personal:"+key;
        if(!result.has(id)) result.set(id,{term,meaning:ref?.zh ?? "",ipa:ref?.ipa,
          occurrence:{paragraph,sentence:line.trim()}});
      }
    }
  });
  return [...result.values()];
}
