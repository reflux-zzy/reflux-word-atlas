import { acceptsSentence, spellingLimit } from "../../lib/spelling";
import { playFile, preloadFiles, spellingCorrectSound } from "../../lib/sound";
import { SpellingSlots } from "../../ui/SpellingSlots";
import { useEffect, useRef, useState, type ReactNode, type MutableRefObject } from "react";
import { useAtlas } from "../../atlas/context";
import { stopAudio } from "../../lib/audio";
import { audioLibraryTrackPath } from "../courses/audioLibrary";
import { previewAudioUrl } from "../reading/readingPreview";
import { useAudioCatalog } from "../courses/useAudioCollections";
import { canonical, submitPersonal, type ContextQuestion } from "../../store/contextReview";
import { filterRemaining } from "../../store/wordStatus";
import { answer, advance, gradeFor } from "../../store/session";
import { store, useStore, type ActiveSession } from "../../store/store";
import { Speak } from "../../ui/Speak";
import { SentenceText } from "../../ui/SentenceText";
import { WordCardExtras } from "../../ui/WordCardExtras";

export function ContextReview({q,session,previous,saveDraft,elapsed}:{
  q:ContextQuestion; session:ActiveSession; previous:ReactNode;
  saveDraft:MutableRefObject<(()=>void)|null>; elapsed:()=>number;
}) {
  const atlas = useAtlas();
  const settings = useStore(s=>s.settings);
  const {index,pending} = session;
  const step = session.steps[index];
  const draft = session.draft?.index===index ? session.draft : undefined;
  const [value,setValue] = useState(draft?.value ?? "");
  const [hint,setHint] = useState(!!((draft?.hints ?? 0) & 1));
  const [heard,setHeard] = useState(!!((draft?.hints ?? 0) & 2));
  const input = useRef<HTMLInputElement>(null);
  const { collections, ready } = useAudioCatalog();
  useEffect(() => { if (settings.sfx) preloadFiles([spellingCorrectSound]); }, [settings.sfx]);
  const collection = collections.find(c=>c.tracks.some(t=>String(t.studyId)===q.course));
  const track = collection?.tracks.find(t=>String(t.studyId)===q.course);
  const url = q.clip ? previewAudioUrl(q.clip) : collection && track && q.range
    ? import.meta.env.BASE_URL + audioLibraryTrackPath("media",collection.id,track.id) : null;
  const ref = atlas.byId.get(step.id);
  const source = q.unit ?? (q.course ? [collection?.title,track?.title ?? "课程 "+q.course,"第 "+((q.index??0)+1)+" 句"].filter(Boolean).join(" · ") : "个人词库");
  useEffect(()=>{
    saveDraft.current=()=>{
      if (pending) return;
      const saved = {index,seconds:elapsed(),hints:Number(hint) + (heard ? 2 : 0),value,revisited:draft?.revisited};
      store.progress(p=>p.session===session ? {...p,session:{...session,draft:saved}} : p);
    };
    return ()=>{saveDraft.current=null};
  },[session,saveDraft,pending,index,elapsed,hint,heard,value,draft?.revisited]);

  function excludeTerm() {
    if (store.get().progress.session !== session) return;
    stopAudio();
    const term = canonical(q.term);
    const remaining = pending ? session : filterRemaining(session, other => other.id !== step.id);
    store.progress(p => ({
      ...p,
      excludedClozeTerms: [...new Set([...(p.excludedClozeTerms ?? []), term])],
      session: remaining ?? session,
    }));
    if (!remaining || remaining === session) advance(elapsed());
  }

  function submit(skip=false) {
    if (store.get().progress.session!==session || step.kind==="intro") return;
    stopAudio();
    if (pending) return advance(elapsed());
    const typed=skip ? "" : value.trim();
    if (!skip && !typed) return;
    const ms=elapsed()*1000;
    const helped=hint || heard || !!draft?.revisited;
    if (step.kind==="reading-card") {
      store.progress(p=>submitPersonal(p,session,typed,ms,helped,settings.retention));
    } else {
      const correct=acceptsSentence(typed, q.term);
      answer(atlas,step,correct,gradeFor("spell",correct,ms,helped),typed);
    }
    const result = store.get().progress.session;
    if (settings.sfx && result?.id === session.id && result.index === index && result.pending?.correct)
      void playFile(spellingCorrectSound, 0.85);
  }

  return <form className="context-review" onSubmit={e=>{e.preventDefault();submit()}}>
    {q.mode === "spell" ? <>
      <p className="stage-label">个人词库 · 看释义拼写</p>
      <div className="context-line">{q.meaning}</div>
      {!pending && <Speak text={q.term} url={null} accent={settings.accent} label="听发音" onActivate={() => input.current?.focus()}
        onHeard={() => { setHeard(true); input.current?.focus(); }} />}
    </> : <>
    <p className="stage-label">原文语境复习 · {source}</p>
    <div className="context-line" lang="en">{pending ? <SentenceText text={q.sentence} showAudio={false}/> : q.prompt}</div>
    <Speak autoPlay={settings.autoplay && !pending && !draft?.revisited && (!!url || !q.course || ready)} text={q.sentence} url={url} range={url ? q.clip ?? q.range : undefined} accent={settings.accent}
      label={url ? q.clip?.paragraphText ? "听原段" : "听原声" : "朗读原句"}/>
    </>}
      <SpellingSlots target={q.term} shown={pending?.value ?? value} pending={pending} input={input} onChange={setValue}
        label={q.mode ? "拼写单词或短语" : "填写原句中缺少的词"} maxLength={spellingLimit(q.term)} />
    {pending ? <>
      <div role="status" className={pending.correct ? "spell-success" : ""}>{pending.correct ? "拼写正确" : pending.value ? "你的答案 · "+pending.value : "已查看答案"}</div>
      <div className="chips"><strong lang="en">{q.term}</strong>
        <Speak text={q.term} url={ref?atlas.audio(ref,settings.accent):null} size="sm" accent={settings.accent}/>
        {!q.mode && q.meaning}
      </div>
      <WordCardExtras mode="sources" id={step.id}/>
    </> : <>
      {hint && <p className="muted">首字母 {q.term[0]} · {q.meaning}</p>}
    </>}
    <footer className="chips">{previous}
      {!pending && <>
        <button type="button" className="btn btn-ghost" disabled={hint} onClick={()=>{setHint(true);input.current?.focus()}}>提示</button>
        <button type="button" className="scene-word" onClick={()=>submit(true)}>不会</button>
      </>}
      {!q.mode && <button type="button" className="btn btn-ghost" onClick={excludeTerm}
        title="仅跳过这个词的原文填空，可在今日页恢复">太简单，不再考</button>}
      <button key={String(!!pending)} type="submit" autoFocus={!!pending} className="btn btn-primary" disabled={!pending&&!value.trim()}>{pending?"继续":"提交"}</button>
    </footer>
  </form>;
}
