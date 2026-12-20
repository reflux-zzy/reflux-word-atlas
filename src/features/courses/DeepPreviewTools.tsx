import { useEffect, useState } from "react";
import { href } from "../../lib/router";
import { isReadingPreviewId, type ReadingPreview, type ReadingPreviewSummary } from "../reading/readingPreview";
import type { CourseReference, PreparedCourse } from "./sourceAdapter";
import { sameLesson, sameTrack, skillRequest } from "./deepPreview";

type Result={chapter?:ReadingPreview; stale?:string; error?:boolean};
export function useDeepPreview(reference:CourseReference,data:PreparedCourse,enabled:boolean) {
  const [result,setResult]=useState<Result>();
  const [revision,refresh]=useState(0);
  const {collectionId,trackId}=reference;
  useEffect(()=>{
    if(!enabled) return;
    const controller=new AbortController();
    const get=async (query:string)=>{
      const response=await fetch(import.meta.env.BASE_URL+"local/reading-previews?"+query,{signal:controller.signal});
      if(!response.ok) throw new Error();
      return response.json();
    };
    const load=async()=>{
      const summaries:ReadingPreviewSummary[]=await get("index=1");
      const ref={collectionId,trackId};
      let stale:string|undefined;
      for(const summary of summaries) {
        // Older running preview servers return no audioRef until restarted.
        if(!sameTrack(ref,summary.audioRef ?? undefined) && !(summary.audioRef===undefined && summary.type==="audio")) continue;
        if(!isReadingPreviewId(summary.id)) continue;
        const chapter:ReadingPreview=await get("id="+encodeURIComponent(summary.id));
        if(chapter.audio?.collection!==collectionId || chapter.audio.track!==trackId) continue;
        if(sameLesson(ref,data.lesson,chapter)) return {chapter};
        stale=chapter.id;
      }
      return {stale};
    };
    void load().then(value=>{if(!controller.signal.aborted)setResult(value)})
      .catch(()=>{if(!controller.signal.aborted)setResult({error:true})});
    return ()=>controller.abort();
  },[enabled,collectionId,trackId,revision,data]);
  return {result,reload:()=>{setResult(undefined);refresh(n=>n+1)}};
}

export function DeepPreviewTools({reference,result,reload}:{reference:CourseReference;result?:Result;reload:()=>void}) {
  const [copied,setCopied]=useState(false);
  const [manual,setManual]=useState(false);
  if(!result) return <p role="status">正在检查本地精读…</p>;
  const {chapter,stale,error}=result;
  const command=skillRequest(reference,chapter?.id ?? stale);
  const copy=async()=>{
    try { await navigator.clipboard.writeText(command); setCopied(true); }
    catch { setManual(true); }
  };
  return <div className="deep-tools">
    {chapter ? <a className="scene-word" href={href({page:"reading-preview",unit:chapter.id})}>
      {chapter.passages?.length?"打开全文与赏析":"打开全文与词卡"} ↗</a>
      : <span>{error?"精读目录读取失败，请重试。":stale?"原字幕已变化，旧精读未自动套用。":"本集还没有精读。"}</span>}
    {!error && !chapter?.passages?.length && <>
      <button type="button" className="chip-btn" onClick={copy}>
        {copied?"已复制，粘贴到 Codex":chapter?"复制补充赏析指令":"复制精读指令"}
      </button>
      <small>将指令发给 Codex，导入后刷新。只在运行技能时使用模型。</small>
      {manual && <textarea aria-label="精读指令" readOnly onFocus={e=>e.target.select()} value={command}/>}
    </>}
    <button type="button" className="scene-word" onClick={reload}>刷新精读</button>
  </div>;
}
