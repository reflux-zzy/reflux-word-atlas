import { NewWordKnown } from "../../ui/NewWordKnown";
import { canonical, submitPersonal } from "../../store/contextReview";
import { ContextReview } from "./ContextReview";
import { WordCardExtras } from "../../ui/WordCardExtras";
import { earlyPractice, gradePersonal } from "../../store/session";
import type { Grade } from "../../store/srs";
import { ArrowRight, Check, Volume2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { play, stopAudio } from "../../lib/audio";
import { useKeys } from "../../lib/useKeys";
import { advance } from "../../store/session";
import { Rating } from "../../store/srs";
import { store, useStore, type ActiveSession, type Step } from "../../store/store";
import { useEntryAutoplay } from "../../lib/useEntryAutoplay";
import { Speak } from "../../ui/Speak";
import { previewAudioUrl } from "../reading/readingPreview";
import { PreviewOriginalSentence } from "../../ui/PreviewOriginalSentence";

import { useStepTimer } from "./useStepTimer";
export function TimedContext(props:Pick<React.ComponentProps<typeof ContextReview>,"session"|"previous"|"saveDraft">) {
  const {session}=props;
  const elapsed=useStepTimer(session.draft?.index===session.index ? session.draft.seconds : 0);
  if (session.contexts?.[session.steps[session.index].id]?.mode === "listen")
    return <PersonalListen session={session} previous={props.previous}/>;
  return <ContextReview {...props} q={session.contexts![session.steps[session.index].id]} elapsed={elapsed}/>;
}

function PersonalListen({ session, previous }: { session: ActiveSession; previous: React.ReactNode }) {
  const { index, pending } = session;
  const id = session.steps[index].id;
  const question = session.contexts![id];
  const settings = useStore(s => s.settings);
  const [attempt, replay] = useState(0);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const elapsed = useStepTimer();
  const started = useRef<number | null>(null);
  useEffect(() => {
    if (pending) return;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => {
      controller.abort();
      setStatus("failed");
    }, 15000);
    const ready = () => {
      clearTimeout(timeout);
      if (controller.signal.aborted) return;
      started.current ??= performance.now();
      setStatus("ready");
    };
    const fail = () => {
      clearTimeout(timeout);
      if (!controller.signal.aborted) setStatus("failed");
    };
    void play(null, question.term, settings.accent, 1, undefined, controller.signal,
      undefined, true, false, ready).then(result => {
      if (result === "recorded" || result === "device") ready();
      else fail();
    }, fail);
    return () => { clearTimeout(timeout); controller.abort(); };
  }, [pending, question.term, settings.accent, attempt]);

  function choose(value: string) {
    if (pending || status !== "ready" || started.current === null) return;
    stopAudio();
    const ms = performance.now() - started.current;
    store.progress(p => submitPersonal(p, session, value, ms, !!session.draft?.revisited, settings.retention));
  }
  function fallback() {
    stopAudio();
    store.progress(p => {
      if (p.session !== session || pending) return p;
      const contexts = { ...session.contexts };
      delete contexts[id];
      if (settings.spell && question.meaning && !canonical(question.meaning).includes(canonical(question.term))) {
        contexts[id] = { ...question, mode: "spell", choices: undefined, prompt: question.meaning };
      }
      return { ...p, session: { ...session, contexts } };
    });
  }
  const next = () => { stopAudio(); advance(elapsed()); };
  const again = () => { setStatus("loading"); replay(n => n + 1); };
  const keys: Record<string, () => void> = pending ? { Enter: next, " ": next } : { " ": again };
  question.choices?.forEach((choice, i) => { keys[String(i + 1)] = () => choose(choice); });
  useKeys(keys);
  return <div className="context-review">
    <p className="stage-label">个人词库 · 听音辨词</p>
    {!pending && <button className="listen-orb" onClick={again} aria-label="再听一遍"><Volume2 size={40}/></button>}
    {!pending && status === "loading" && <p role="status">正在播放…</p>}
    {!pending && status === "failed" && <>
      <p role="alert">发音未播完，可以重听或换题型。</p>
      <button className="btn btn-ghost" onClick={fallback}>换题型</button>
    </>}
    {(pending || status === "ready") && <ul className="options options-en">
      {question.choices?.map((choice, i) => {
        const answer = choice === canonical(question.term);
        const selected = choice === pending?.value;
        return <li key={choice}>
          <button className={"option " + (!pending ? "" : answer ? "is-answer" : selected ? "is-chosen" : "is-dim")}
            disabled={!!pending} onClick={() => choose(choice)}>
            <kbd>{i + 1}</kbd><span lang="en">{choice}</span>
            {pending && answer && <Check className="option-mark"/>}
            {pending && selected && !answer && <X className="option-mark"/>}
          </button>
        </li>;
      })}
    </ul>}
    {pending && <>
      <div role="status">{pending.correct ? "答对了" : "正确答案"} · <strong>{question.term}</strong>
        <Speak text={question.term} url={null} size="sm" accent={settings.accent}/> {question.meaning}</div>
      <WordCardExtras mode="sources" id={id} />
    </>}
    <footer className="chips">{previous}
      {pending ? <button autoFocus className="btn btn-primary" onClick={next}>继续</button>
        : status === "ready" && <button className="scene-word" onClick={() => choose("")}>不会</button>}
    </footer>
  </div>;
}

export function PersonalReview({step,session,previous}:{step:Extract<Step,{kind:"reading-card"}>;session:ActiveSession;previous:React.ReactNode}) {
 const settings=useStore(s=>s.settings);
 const item=useStore(s=>s.progress.personal?.[step.id]);
 const [shown,show]=useState(false);
 const elapsed=useStepTimer();
 const done=!!session.graded[step.id] || session.index < (session.furthestIndex??session.index) || !item || item.paused || (!earlyPractice(session,item.card?.due) && (item.card?.due??0)>Date.now());
 const next=(grade?:Grade)=>{
   stopAudio();
   if(store.get().progress.session!==session)return;
   if(grade && !done)store.progress(p=>gradePersonal(p,step.id,grade,settings.retention));
   advance(elapsed());
 };
 return <div className="intro reading-review-card"><p className="stage-label">个人词库 · {item?.card?"复习":"新词"}</p>
 <h2 className="headword" lang="en">{step.word.term}</h2>
 <Speak text={step.word.term} accent={settings.accent} url={null}/>
 {(shown || done) && <div className="reading-review-meaning"><p>{step.word.meaning}</p>
 {item?.sentence && !step.word.occurrence && <PreviewOriginalSentence sentence={item.sentence} accent={settings.accent}/>}
 {step.word.occurrence && <PreviewOriginalSentence sentence={step.word.occurrence.sentence} clip={step.audio} accent={settings.accent}/>}
 <WordCardExtras mode="personal" id={step.id} term={step.word.term} /></div>}
 <footer className="reading-review-actions">{previous}
 {!done && <NewWordKnown id={step.id} />}
 {done?<button className="btn btn-primary" onClick={()=>next()}>继续</button>:!shown?<button className="btn btn-primary" onClick={()=>show(true)}>查看释义</button>:
 ([Rating.Again,Rating.Hard,Rating.Good,Rating.Easy] as const).map((grade,i)=><button key={grade} className="btn btn-ghost" onClick={()=>next(grade)}>{["忘了","模糊","记得","轻松"][i]}</button>)}
 </footer></div>
}

export function ReadingCard({ step, previous }: { step: Extract<Step, { kind: "reading-card" }>; previous: React.ReactNode }) {
  const { word, audio } = step;
  const accent = useStore((s) => s.settings.accent);
  const url = audio ? previewAudioUrl(audio) : null;
  useEntryAutoplay(null, ".reading-review-card", word.term, word.occurrence?.sentence, audio && url && !audio.paragraphText ? { ...audio, url } : undefined);
  const elapsed = useStepTimer();
  const next = () => {
    stopAudio();
    advance(elapsed());
  };
  useKeys({ Enter: next, " ": next, ArrowRight: next });
  return (
    <div className="intro reading-review-card">
      <p className="stage-label"><span className="dot dot-new" /> 预习词卡</p>
      <h2 className="headword" lang="en">{word.term}</h2>
      <Speak url={null} text={word.term} accent={accent} label={word.ipa && <span className="ipa">{word.ipa}</span>} />
      <div className="reading-review-meaning">
        <p className="reading-kicker">本章用法</p>
        <p className="reading-review-gloss">{word.meaning}</p>
        {word.hint && <p className="reading-review-hint">{word.hint}</p>}
        {word.occurrence && <PreviewOriginalSentence sentence={word.occurrence.sentence} clip={audio} accent={accent} />}
      </div>
      <div className="reading-dictionaries">
        <WordCardExtras mode="dictionary" term={word.term} />

      </div>
      <footer className="reading-review-actions">
        {previous}
        <button type="button" className="btn btn-primary" onClick={next}>继续 <ArrowRight size={17} /></button>
      </footer>
    </div>
  );
}
