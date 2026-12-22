import { PreviewKnown } from "../../ui/PreviewKnown";
import { previewStatus } from "../../store/wordRegistry";
import { PreviewModes } from "../../ui/PreviewModes";
import { DeepPreviewTools, useDeepPreview } from "./DeepPreviewTools";
import { deepCandidates } from "./deepPreview";
import { useEffect, useMemo, useRef, useState } from "react";
import { useAtlas } from "../../atlas/context";
import { openWord } from "../../lib/router";
import { flush, store, useStore } from "../../store/store";
import { Speak } from "../../ui/Speak";
import { toast } from "../../ui/Toast";
import { definition } from "../vocabulary/collectWords";
import { CourseDictionary } from "./CourseDictionary";
import type { CourseReference, PreparedCourse } from "./sourceAdapter";
import { loadCoursePosition, loadCourseResults, saveCoursePosition } from "./progressIdentity";
import { candidatesFor, confirmPreview, previewWindow } from "./preview";

export function CoursePreview({reference,data,wordmap,enter}:{
  reference:CourseReference;
  data:PreparedCourse;
  wordmap:Readonly<Record<string,string>>;
  enter:(position?:number)=>void;
}) {
  const atlas=useAtlas();
  const progress=useStore(s=>s.progress);
  const accent=useStore(s=>s.settings.accent);
  const course=String(reference.studyId);
  const {sentences}=data;
  const [rows]=useState(()=>previewWindow(progress,course,sentences,loadCoursePosition(course,sentences),loadCourseResults(course,sentences)));
  const draftKey="word-atlas:preview-draft:"+progress.datasetId+":"+course;
  const batch=JSON.stringify(rows.map(row=>row.identity));
  const [selected,setSelected]=useState<Set<string>>(()=>{
    try {
      const draft=JSON.parse(localStorage.getItem(draftKey) ?? "null");
      if(draft?.batch===batch && Array.isArray(draft.ids)) return new Set<string>(draft.ids);
    } catch { /* Storage unavailable or malformed draft. */ }
    return new Set<string>();
  });
  const [showAll,setShowAll]=useState(false);
  const [lookup,setLookup]=useState<import("./preview").Candidate["item"]>();
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState("");
  const mounted=useRef(true);
  useEffect(()=>{mounted.current=true;return ()=>{mounted.current=false}},[]);
  const words=useMemo(()=>new Map(atlas.words.map(w=>[w.word.toLowerCase(),w])),[atlas]);
  const seen = rows.every(row => row.seen);
  const quick=useMemo(()=>candidatesFor(course,seen ? rows : rows.filter(row => !row.seen),words,wordmap),[course,rows,seen,words,wordmap]);
  const first=rows[0];
  const [deep,setDeep]=useState(!first);
  const [requested,request]=useState(!first || selected.size>0);
  const {result,reload}=useDeepPreview(reference,data,requested);
  const chapter=result?.chapter;
  const precise=useMemo(()=>chapter ? deepCandidates(course,chapter,sentences,words,wordmap) : [],
    [chapter,course,sentences,words,wordmap]);
  const all=new Map([...quick,...precise].map(c=>[c.id,c]));
  const candidates=deep ? precise : quick;
  const chosen=[...all.values()].filter(c=>selected.has(c.id) && !previewStatus(progress,c.id));
  const missing=[...selected].some(id=>!all.has(id));
  const locked=saving || missing || (requested && !result);
  const fresh=candidates.filter(c=>!previewStatus(progress,c.id));


  function select(id:string,checked:boolean) {
    const next=new Set(selected);
    if(checked) next.add(id); else next.delete(id);
    setSelected(next);
    try { localStorage.setItem(draftKey,JSON.stringify({batch,ids:[...next]})); }
    catch { setError("暂时无法保存勾选草稿，请在离开前确认。"); }
  }

  async function finish() {
    if(locked) return;
    setSaving(true);
    setError("");
    try {
      const meanings=new Map<string,string>();
      for(const {id,item,ref,detail} of chosen) {
        if(!mounted.current) return;
        if(!ref) meanings.set(id,detail?.meaning ?? await definition(item.word));
      }
      if(!mounted.current) return;
      if(store.get().progress.datasetId!==progress.datasetId) throw new Error("词库已经切换，请重新打开预习。");
      store.progress(p=>confirmPreview(p,deep?[]:rows,chosen,meanings));
      const moved=first && loadCoursePosition(course,sentences)!==first.at;
      if(moved) saveCoursePosition(course,sentences,first.at);
      flush();
      if(store.get().saveError) throw new Error("未能保存预习进度，请检查存储空间后重试。");
      try { localStorage.removeItem(draftKey); } catch { /* Already saved to progress. */ }
      const pending=[...meanings.values()].filter(v=>!v).length;
      if(pending) toast(pending+" 个词暂缺释义，已保留在课程生词本和个人词库待确认列表。");
      enter(moved ? first.at : undefined);
    } catch(e) {
      setError(e instanceof Error?e.message:"保存失败，请重试");
      setSaving(false);
    }
  }
  return <section className="panel course-prep">
    <PreviewModes course deep={deep} disabled={saving} change={value=>{if(value) request(true); setDeep(value)}}/>
    <div className="prep-head">
      <div>
        <p className="eyebrow">{reference.series} · {reference.title} · 共 {sentences.length} 句</p>
        {deep ? <h2>{chapter ? "整集精读 · "+precise.length+" 个词与短语":"整集精读"}</h2> : first ? <h2>{first.sentence.group} · 第 {first.at+1}–{rows[rows.length-1].at+1} 句{seen?" · 已预习":""}</h2> : <h2>当前位置之后没有待听写的句子</h2>}
        <p className="muted">{deep ? (first ? "选词后从第 "+(first.at+1)+" 句继续听写。":"听写已到末尾，可返回逐句学词回顾。") : !first ? "可切换到下一章预习。" : seen?"已保存这段的选词，可直接继续听写。":"勾选不熟悉的词，点词查看词卡。未选的词不改变学习状态。"}</p>
      </div>
      <button className="btn btn-primary" disabled={locked} onClick={finish}>
        {saving?"正在保存…":chosen.length?"收录 "+chosen.length+(first?" 词并听写":" 词并返回课程"):!first?"返回课程":deep||seen?"继续听写":"完成预习，去听写"}
      </button>
    </div>
    {deep && <DeepPreviewTools reference={reference} result={result} reload={reload}/>}
    {missing && result && <p role="status">有勾选的词暂时无法加载。请刷新精读，或
      <button className="scene-word" onClick={()=>{
        const ids=[...selected].filter(id=>all.has(id));
        setSelected(new Set(ids));
        try {localStorage.setItem(draftKey,JSON.stringify({batch,ids}));} catch {setError("草稿保存失败");}
      }}>移除失效勾选</button></p>}
    {error && <p role="alert">{error}</p>}
    {!!candidates.length && <>
    <div className="prep-filter">
      <span>{fresh.length} 个可选词 · 已选 {chosen.length}</span>
      <label><input type="checkbox" checked={showAll} onChange={e=>setShowAll(e.target.checked)}/> 显示已学和已收录词</label>
    </div>
    <div className="prep-grid">
      {(showAll?candidates:fresh).map(({item,id,ref,count,detail})=>{
        const status=previewStatus(progress,id);
        return <div key={id} className={"prep-word"+(!status && selected.has(id)?" picked":"")}>
          <input type="checkbox" aria-label={"选为生词 "+item.word} disabled={saving || !!status}
            checked={!status && selected.has(id)} onChange={e=>select(id,e.target.checked)}/>
          <button type="button" className="prep-detail" onClick={()=>ref?openWord(id):setLookup(item)}>
            <strong lang="en">{detail?.term ?? item.word}</strong> {count>1 && <small>×{count}</small>}
            <span>{status ? status+" · " : ""}{detail?.meaning ?? ref?.zh ?? "本地词典"}</span>
            {detail?.hint && <small>{detail.hint}</small>}
          </button>
          <PreviewKnown progress={progress} id={id} term={detail?.term ?? item.word} disabled={saving} onMark={()=>select(id,false)}/>
          <Speak url={ref?atlas.audio(ref,accent):null} text={item.word} accent={accent} size="sm"/>
        </div>;
      })}
    </div>
    {!fresh.length && !showAll && <p className="muted">这段没有需要新收录的词，可以直接听写。</p>}
    {candidates.length > 12 && <div className="prep-footer"><button className="btn btn-primary" disabled={locked} onClick={finish}>{saving?"正在保存…":"确认并开始听写"}</button></div>}
    <p className="muted">确认后同步到本集生词本和今日计划，拼对一次仍保留复习资格。查不到释义的词留在个人词库待确认。</p>
    </>}
    {lookup && <CourseDictionary source={lookup} auto word={lookup.word} key={lookup.word} onClose={()=>setLookup(undefined)}/>}
  </section>;
}
