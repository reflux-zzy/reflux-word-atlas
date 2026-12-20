import { accepts, spellingLimit } from "../lib/spelling";
import { stepBreakdown } from "../store/session";
import { canonical, submitPersonal } from "../store/contextReview";
import { SpellingSlots } from "./SpellingSlots";
import { buildMixedSession } from "../store/contextReview";
import { useSources } from "../ui/WordSources";
import { ContextReview } from "./ContextReview";
import { WordSources } from "../ui/WordSources";
import { gradePersonal } from "../store/session";
import type { Grade } from "../store/srs";
import { leaveReading, reviewReturn } from "../store/readingSessions";
import { syncLearningMilestone } from "../features/progress-sync/progressSyncClient";
import { ArrowLeft, ArrowRight, Check, Lightbulb, RotateCcw, Share2, Volume2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { prefetch, useAtlas, useEntry } from "../atlas/context";
import type { Entry, WordRef } from "../atlas/types";
import { play, stopAudio } from "../lib/audio";
import { burst } from "../lib/burst";
import { cue } from "../lib/sound";
import { go, openWord } from "../lib/router";
import { gap, normalize } from "../lib/text";
import { answer, advance, buildSession, gradeFor, previousStep, sessionStats } from "../store/session";
import { Rating } from "../store/srs";
import { store, useStore, type ActiveSession, type QuizKind, type Step } from "../store/store";
import { EntryView } from "../ui/EntryView";
import { LookupText } from "../ui/LookupText";
import { LocalDictionary } from "../features/dictionary/LocalDictionary";
import { Illustration } from "../ui/Illustration";
import { Galaxy } from "../galaxy/Galaxy";
import { AmbiencePicker } from "../ui/Ambience";
import { Ring } from "../ui/Ring";
import { useEntryAutoplay } from "../lib/useEntryAutoplay";
import { Speak } from "../ui/Speak";
import { shareSession } from "../ui/shareSession";
import { EudicLookup } from "../ui/EudicLookup";
import { previewAudioUrl } from "../features/reading/readingPreview";
import { PreviewOriginalSentence } from "../ui/PreviewOriginalSentence";

export function Learn() {
  const atlas = useAtlas();
  const contextSources = useSources();
  const session = useStore((s) => s.progress.session);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const { progress, settings } = store.get();
    if (!progress.session) {
      const s = buildMixedSession(atlas, progress, settings, contextSources);
      if (!s.steps.length) {
        go({ page: "today" }, null, true);
        return;
      }
      store.progress((p) => ({ ...p, session: s }));
    }
  }, [atlas,contextSources]);

  const ids = useMemo(() => [...new Set(session?.steps.filter((s) => s.kind !== "reading-card").map((s) => s.id) ?? [])], [session?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!ids.length) {
      setReady(true);
      return;
    }
    let live = true;
    // Load the first chunk before rendering, the rest in the background.
    prefetch(atlas, ids.slice(0, 6)).then(() => live && setReady(true));
    void prefetch(atlas, ids);
    return () => {
      live = false;
    };
  }, [atlas, ids]);

  useEffect(() => () => stopAudio(), []);

  if (!session || !ready) return <div className="learn learn-loading"><span className="spinner" /></div>;
  if (session.finished || session.index >= session.steps.length) return <Summary session={session} />;
  return <Runner session={session} />;
}

function Runner({ session }: { session: ActiveSession }) {
  const step = session.steps[session.index];
  const total = session.steps.length;
  const saveDraft = useRef<(() => void) | null>(null);
  const back = () => {
    if (!session.index) return;
    stopAudio();
    saveDraft.current?.();
    previousStep();
  };
  useKeys({ ArrowLeft: back });
  const previous = <button type="button" className="learn-previous" onClick={back}
    disabled={!session.index} title="上一步（←）"><ArrowLeft size={16} /> 上一步</button>;
  const exit = () => {
    saveDraft.current?.();
    stopAudio();
    go(reviewReturn(session.readingUnit));
  };
  return (
    <div className="learn">
      <header className="learn-top">
        <button className="icon-btn" onClick={exit} aria-label="暂停并返回">
          <X size={22} />
        </button>
        <div className="learn-progress" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={session.index}>
          <span style={{ width: `${(session.index / total) * 100}%` }} />
        </div>
        <span className="learn-count" title="当前步骤 / 总步骤（含看卡和重练）">
          {session.index + 1}
          <small>/{total}</small>
        </span>
        <AmbiencePicker />
      </header>
      <main className={`learn-stage ${step.kind === "intro" ? "has-intro" : ""}`} key={`${session.id}-${session.index}`}>
        {session.contexts?.[step.id] && !("retry" in step && step.retry)
          ? <TimedContext session={session} previous={previous} saveDraft={saveDraft}/>
          : step.kind === "intro" ? <Intro step={step} previous={previous} />
          : step.kind === "reading-card" && step.assess ? <PersonalReview step={step} session={session} previous={previous}/>
          : step.kind === "reading-card" ? <ReadingCard step={step} previous={previous} />
          : <Quiz saveDraft={saveDraft} step={step} session={session} previous={previous} />}
      </main>
    </div>
  );
}

function useStepTimer(initial = 0) {
  const t = useRef({ start: performance.now(), total: initial, paused: document.hidden });
  useEffect(() => {
    const change = () => {
      const clock = t.current;
      if (!clock.paused) clock.total += (performance.now() - clock.start) / 1000;
      clock.start = performance.now();
      clock.paused = document.hidden || !document.hasFocus();
    };
    document.addEventListener("visibilitychange", change);
    window.addEventListener("blur", change);
    window.addEventListener("focus", change);
    return () => {
      document.removeEventListener("visibilitychange", change);
      window.removeEventListener("blur", change);
      window.removeEventListener("focus", change);
    };
  }, []);
  return () => t.current.total + (t.current.paused ? 0 : (performance.now() - t.current.start) / 1000);
}

function TimedContext(props:Pick<React.ComponentProps<typeof ContextReview>,"session"|"previous"|"saveDraft">) {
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
      <WordSources id={id}/>
    </>}
    <footer className="chips">{previous}
      {pending ? <button autoFocus className="btn btn-primary" onClick={next}>继续</button>
        : status === "ready" && <button className="scene-word" onClick={() => choose("")}>不会</button>}
    </footer>
  </div>;
}

function PersonalReview({step,session,previous}:{step:Extract<Step,{kind:"reading-card"}>;session:ActiveSession;previous:React.ReactNode}) {
 const settings=useStore(s=>s.settings);
 const item=useStore(s=>s.progress.personal?.[step.id]);
 const [shown,show]=useState(false);
 const elapsed=useStepTimer();
 const done=!!session.graded[step.id] || session.index < (session.furthestIndex??session.index) || !item || item.paused || (item.card?.due??0)>Date.now();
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
 <WordSources id={step.id}/><EudicLookup term={step.word.term}/></div>}
 <footer className="reading-review-actions">{previous}
 {done?<button className="btn btn-primary" onClick={()=>next()}>继续</button>:!shown?<button className="btn btn-primary" onClick={()=>show(true)}>查看释义</button>:
 ([Rating.Again,Rating.Hard,Rating.Good,Rating.Easy] as const).map((grade,i)=><button key={grade} className="btn btn-ghost" onClick={()=>next(grade)}>{["忘了","模糊","记得","轻松"][i]}</button>)}
 </footer></div>
}

function ReadingCard({ step, previous }: { step: Extract<Step, { kind: "reading-card" }>; previous: React.ReactNode }) {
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
        <LocalDictionary word={word.term} />

      </div>
      <footer className="reading-review-actions">
        {previous}
        <button type="button" className="btn btn-primary" onClick={next}>继续 <ArrowRight size={17} /></button>
      </footer>
    </div>
  );
}

function Intro({ step, previous }: { step: Step; previous: React.ReactNode }) {
  const { entry } = useEntry(step.id);
  const elapsed = useStepTimer();
  useEntryAutoplay(entry?.id ?? null, ".intro");
  const next = useCallback(() => {
    stopAudio();
    if (store.get().settings.sfx) void cue("flip");
    advance(elapsed());
  }, [elapsed]);
  useKeys({ Enter: next, " ": next });
  if (!entry) return <span className="spinner" />;
  return (
    <div className="intro">
      <p className="stage-label">
        <span className="dot dot-new" /> 初次见面
      </p>
      <EntryView entry={entry} mode="intro" />
      <footer className="learn-actions">
        {previous}
        <button className="btn btn-primary btn-xl" onClick={next} autoFocus>
          开始练习 <ArrowRight size={20} />
        </button>
        <span className="hint-keys">
          <kbd>Enter</kbd> 继续
        </span>
      </footer>
    </div>
  );
}

const KIND_LABEL: Record<QuizKind, string> = {
  meaning: "它是什么意思？",
  picture: "看图，补全这句话",
  listen: "听，是哪个词？",
  spell: "拼出这个词",
};

type LookupActions = {
  onLookup: (id: string) => void;
  onUnknown: (word: string) => void;
};

function Quiz({ step, session, previous, saveDraft }: { saveDraft: React.MutableRefObject<(() => void) | null>; step: Step & { kind: QuizKind }; session: ActiveSession; previous: React.ReactNode }) {
  const atlas = useAtlas();
  const ref = atlas.byId.get(step.id)!;
  const { entry } = useEntry(step.id);
  const settings = useStore((s) => s.settings);
  const pending = session.pending;
  const legacyReview = !pending && session.index < (session.furthestIndex ?? session.index);
  const playback = useEntryAutoplay(pending && entry ? step.id : null, ".learn-stage", undefined, undefined, undefined,
    !!(pending && settings.finishExample && entry?.ex[0] && atlas.audio(entry,"ex")));
  const draft = session.draft?.index === session.index ? session.draft : undefined;
  const elapsed = useStepTimer(draft?.seconds);
  const [hints, setHints] = useState(draft?.hints ?? 0);
  const spellInput = useRef<HTMLInputElement>(null);
  const typed = useRef(draft?.value ?? "");
  useEffect(() => {
    saveDraft.current = () => {
      if (pending || legacyReview) return;
      const snapshot = { index: session.index, seconds: elapsed(), revisited: draft?.revisited, hints, value: typed.current };
      store.progress(p => p.session === session ? { ...p, session: { ...session, draft: snapshot } } : p);
    };
    return () => { saveDraft.current = null; };
  }, [draft?.revisited, elapsed, hints, legacyReview, pending, saveDraft, session]);
  const [localWord, setLocalWord] = useState<string>();
  const options = useMemo(() => (step.options ?? []).map((id) => atlas.byId.get(id)!).filter(Boolean), [atlas, step.options]);

  const submit = useCallback(
    (value: string, correct: boolean) => {
      if (pending || legacyReview) return;
      const ms = elapsed() * 1000;
      if (correct) {
        const el = document.querySelector<HTMLElement>(step.kind === "spell" ? ".slots" : `[data-option="${value}"]`);
        const r = el?.getBoundingClientRect();
        if (r) burst(r.left + r.width / 2, r.top + r.height / 2);
      }
      if (settings.sfx) void cue(correct ? "correct" : "wrong");
      answer(atlas, step, correct, gradeFor(step.kind, correct, ms, hints > 0 || !!draft?.revisited), value);
      if (entry && !settings.autoplay) void play(atlas.audio(entry, settings.accent), entry.w, settings.accent);
    },
    [pending, legacyReview, elapsed, settings, atlas, step, hints, entry, draft?.revisited],
  );

  const next = useCallback(() => {
    if (playback.locked) return;
    stopAudio();
    advance(elapsed());
  }, [elapsed, playback.locked]);

  useEffect(() => {
    if (step.kind === "listen" && entry && !pending) void play(atlas.audio(entry, settings.accent), entry.w, settings.accent);
  }, [step.kind, entry, atlas, settings.accent, pending]);

  const keys: Record<string, () => void> = {};
  if (pending || legacyReview) {
    keys.Enter = next;
    keys[" "] = next;
  } else if (step.kind !== "spell") {
    options.forEach((o, i) => (keys[String(i + 1)] = () => submit(o.id, o.id === ref.id)));
  }
  useKeys(keys);

  if (!entry) return <span className="spinner" />;
  if (legacyReview) return <div className="intro">
    <p className="stage-label">已完成的练习</p>
    <EntryView entry={entry} mode="reveal" />
    <footer className="learn-actions">
      {previous}
      <button type="button" className="btn btn-primary btn-xl" onClick={next} autoFocus>继续 <ArrowRight size={20} /></button>
    </footer>
  </div>;
  const sentence = entry.ex[0] ? gap(entry.ex[0].en, entry.w) : null;
  const lookup: LookupActions = {
    onLookup: (id) => {
      stopAudio();
      openWord(id);
    },
    onUnknown: (word) => {
      stopAudio();
      setLocalWord(word);
    },
  };

  return (
    <div className={`quiz quiz-${step.kind} ${pending ? (pending.correct ? "is-right" : "is-wrong") : ""}`}>
      <p className="stage-label">
        <span className={`dot ${step.retry ? "dot-retry" : "dot-review"}`} />
        {step.retry ? "再见一面 · " : ""}
        {KIND_LABEL[step.kind]}
      </p>

      <section className="prompt">
        {step.kind === "meaning" && (
          <div className="prompt-word">
            <h2 className="headword" lang="en">
              {entry.w}
            </h2>
            <Speak url={atlas.audio(entry, settings.accent)} text={entry.w} accent={settings.accent} label={<span className="ipa">{settings.accent === "us" ? entry.us || entry.uk : entry.uk || entry.us}</span>} />
          </div>
        )}
        {step.kind === "picture" && (
          <div className="prompt-picture">
            <Illustration src={atlas.img(entry)} word={entry.w} topic={ref.topic} eager />
            <p className="cloze" lang="en">
              {sentence ? (
                <>
                  <LookupText text={sentence.before} {...lookup} />
                  <span className="blank">{pending ? sentence.hidden : "　　　"}</span>
                  <LookupText text={sentence.after} {...lookup} />
                </>
              ) : (
                entry.senses[0].zh
              )}
            </p>
            {sentence && pending && <p className="cloze-zh">{entry.ex[0].zh}</p>}
          </div>
        )}
        {step.kind === "listen" && (
          <div className="prompt-listen">
            <button className="listen-orb" onClick={() => play(atlas.audio(entry, settings.accent), entry.w, settings.accent)} aria-label="再听一遍">
              <Volume2 size={40} strokeWidth={1.6} />
              <span />
            </button>
            <button className="link" onClick={() => play(atlas.audio(entry, settings.accent), entry.w, settings.accent, 0.7)}>
              慢速再听
            </button>
          </div>
        )}
        {step.kind === "spell" && <SpellPrompt focus={() => spellInput.current?.focus({ preventScroll: true })} entry={entry} refw={ref} hints={hints} lookup={lookup} />}
      </section>

      {step.kind === "spell" ? (
        <SpellInput input={spellInput} typedText={typed} entry={entry} pending={pending} hints={hints} onHint={() => setHints((h) => Math.min(entry.w.length - 1, h + 1))} onSubmit={(v) => submit(v, accepts(normalize(v), normalize(entry.w)))} />
      ) : (
        <ul className={`options ${step.kind === "meaning" ? "options-zh" : "options-en"}`}>
          {options.map((o, i) => {
            const isAnswer = o.id === ref.id;
            const chosen = pending?.value === o.id;
            const cls = pending ? (isAnswer ? "is-answer" : chosen ? "is-chosen" : "is-dim") : "";
            return (
              <li key={o.id}>
                <button className={`option ${cls}`} data-option={o.id} onClick={() => submit(o.id, isAnswer)} disabled={!!pending}>
                  <kbd>{i + 1}</kbd>
                  <span lang={step.kind === "meaning" ? "zh" : "en"}>{step.kind === "meaning" ? o.zh : o.word}</span>
                  {pending && isAnswer && <Check size={20} className="option-mark" />}
                  {pending && chosen && !isAnswer && <X size={20} className="option-mark" />}
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {pending ? <Feedback playback={playback} entry={entry} refw={ref} correct={pending.correct} onNext={next} lookup={lookup} previous={previous} />
        : <footer className="quiz-navigation">{previous}</footer>}
      {localWord && <LocalDictionary key={localWord} word={localWord} auto onClose={() => setLocalWord(undefined)} />}
    </div>
  );
}

function SpellPrompt({ entry, refw, hints, lookup, focus }: { focus: () => void; entry: Entry; refw: WordRef; hints: number; lookup: LookupActions }) {
  const atlas = useAtlas();
  const accent = useStore((s) => s.settings.accent);
  const sentence = entry.ex[0] ? gap(entry.ex[0].en, entry.w) : null;
  void hints;
  return (
    <div className="prompt-spell">
      <Illustration src={atlas.img(entry)} word={entry.w} topic={refw.topic} eager className="spell-art" />
      <div>
        <p className="spell-zh">
          <span className="pos">{entry.senses[0].pos}</span> {entry.senses[0].zh}
        </p>
        {sentence && (
          <p className="cloze cloze-sm" lang="en">
            <LookupText text={sentence.before} {...lookup} />
            <span className="blank">　　　</span>
            <LookupText text={sentence.after} {...lookup} />
          </p>
        )}
        <Speak url={atlas.audio(entry, accent)} text={entry.w} accent={accent} size="sm" label="听发音" onActivate={focus} />
      </div>
    </div>
  );
}

function SpellInput({ input, typedText, entry, pending, hints, onHint, onSubmit }: { input: React.RefObject<HTMLInputElement | null>; typedText: React.MutableRefObject<string>; entry: Entry; pending?: { correct: boolean; value: string }; hints: number; onHint: () => void; onSubmit: (v: string) => void }) {
  const [value, setValue] = useState(typedText.current);
  const target = entry.w;
  const prefix = target.slice(0, hints);
  useEffect(() => {
    if (hints && !normalize(value).startsWith(normalize(prefix))) setValue(prefix);
    input.current?.focus();
  }, [hints]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = pending ? pending.value : value;
  return (
    <form
      className="spell"
      onSubmit={(e) => {
        e.preventDefault();
        if (!pending && value.trim()) onSubmit(value);
      }}
    >
      <SpellingSlots target={target} shown={shown} pending={pending} input={input}
        maxLength={spellingLimit(target)} onChange={v => setValue(typedText.current = v)} />
      {!pending && (
        <div className="spell-actions">
          <button type="button" className="btn btn-ghost" onClick={onHint} disabled={hints >= target.length - 1}>
            <Lightbulb size={17} /> 提示字母
          </button>
          <button type="submit" className="btn btn-primary" disabled={!value.trim()}>
            确认 <kbd>Enter</kbd>
          </button>
        </div>
      )}
    </form>
  );
}

function Feedback({ playback, entry, refw, correct, onNext, lookup, previous }: { playback:ReturnType<typeof useEntryAutoplay>; entry: Entry; refw: WordRef; correct: boolean; onNext: () => void; lookup: LookupActions; previous: React.ReactNode }) {
  const atlas = useAtlas();
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if(!playback.locked && !document.querySelector('[role="dialog"]')) btn.current?.focus({ preventScroll:true });
  }, [playback.locked]);
  return (
    <div className={`feedback ${correct ? "is-right" : "is-wrong"}`} role="status">
      <div className="feedback-inner">
        <button type="button" className="feedback-card-open" aria-label={"打开词卡：" + entry.w} onClick={() => openWord(entry.id)}><Illustration src={atlas.img(entry, "thumb")} word={entry.w} topic={refw.topic} className="feedback-art" /></button>
        <div className="feedback-text">
          <p className="feedback-verdict">{correct ? "答对了" : "没关系，记住它"}</p>
          <p className="feedback-word">
            <b lang="en">{entry.w}</b>
            <span className="ipa">{entry.uk || entry.us}</span>
          </p>
          <p className="feedback-zh">
            {entry.senses
              .slice(0, 2)
              .map((s) => `${s.pos} ${s.zh}`)
              .join("　")}
          </p>
          {entry.ex[0] && (
            <p className="feedback-ex" lang="en">
              <LookupText text={entry.ex[0].en} highlight={entry.w} {...lookup} />
              {playback.locked ? (
                <button type="button" className="scene-word" onClick={playback.replay} aria-label="重播例句"><Volume2 size={16}/></button>
              ) : <Speak className="inline-voice" size="sm" url={atlas.audio(entry,"ex")} text={entry.ex[0].en} label="例句" />}
            </p>
          )}
        </div>
        <div className="feedback-actions">
          {previous}
          {playback.locked && playback.phase==="interrupted" ?
            <button className="btn btn-ghost" onClick={playback.replay}>重听例句</button> :
            <button ref={btn} disabled={playback.locked} className={`btn btn-xl ${correct ? "btn-sage" : "btn-terra"}`} onClick={onNext}>
              {playback.locked ? "听完例句再继续" : <>继续 <ArrowRight size={20} /></>}
            </button>}
        </div>
      </div>
    </div>
  );
}

function Summary({ session }: { session: ActiveSession }) {
  const atlas = useAtlas();
  useEffect(() => {
    syncLearningMilestone();
    if (store.get().settings.sfx) void cue("complete");
  }, []);
  const stats = sessionStats(session);
  const readingCards = session.steps.filter((step) => step.kind === "reading-card" && !step.assess).length;
  const counts = stepBreakdown(session);
  const personal = useStore(s => s.progress.personal);
  const words = [...new Map(session.steps.map(step => [step.id, step])).values()].flatMap(step => {
    const ref = atlas.byId.get(step.id);
    const item = step.kind === "reading-card" ? step.word : personal?.[step.id];
    if (!ref && !item) return [];
    return [{ id: step.id, ref, word: ref?.word ?? item!.term, zh: ref?.zh ?? item!.meaning }];
  });
  const wrong = words.filter((w) => (w.ref || personal?.[w.id]) && session.graded[w.id] === Rating.Again);
  const minutes = Math.max(1, Math.round(((session.finished ?? Date.now()) - session.started) / 60000));
  const done = () => {
    store.progress((p) => p.session?.readingUnit ? leaveReading(p) : ({ ...p, session: null }));
    go(reviewReturn(session.readingUnit));
  };
  const again = () => {
    const { progress, settings } = store.get();
    const round = buildSession(atlas, progress, settings, { ids: wrong.map(w => w.id) });
    const contexts = Object.fromEntries(wrong.flatMap(w => {
      const question = session.contexts?.[w.id];
      return !w.ref && question ? [[w.id, question]] : [];
    }));
    store.progress(p => ({ ...p, session: { ...round, contexts, readingUnit: session.readingUnit } }));
  };
  return (
    <div className="learn summary">
      <div className="summary-card">
        <div className="summary-sky">
          <Galaxy mode="mini" highlight={words.filter(w => w.ref).map(w => w.id)} ignite />
          <p>{readingCards ? `已看 ${readingCards} 张预习词卡` : `本轮作答 ${stats.total} 个词`}</p>
        </div>
        <p className="eyebrow">这一程结束了</p>
        <h1 className="display">{!stats.total && readingCards ? "本轮预习完成。" : stats.accuracy >= 90 ? "漂亮的一程。" : stats.accuracy >= 60 ? "稳稳向前。" : "错过的，会再相遇。"}</h1>
        <div className="summary-stats">
          {(!readingCards || stats.total > 0) && <Ring value={stats.accuracy / 100} size={128} tone={stats.accuracy >= 60 ? "sage" : "terra"}>
            <b>{stats.accuracy}%</b>
            <small>首次正确</small>
          </Ring>}
          <dl>
            <div>
              <dt>新词</dt>
              <dd>{session.newIds.length}</dd>
            </div>
            <div>
              <dt>复习</dt>
              <dd>{session.reviewIds.length}</dd>
            </div>
            <div>
              <dt>用时</dt>
              <dd>
                {minutes}
                <small>分钟</small>
              </dd>
            </div>
          </dl>
        </div>
        <p className="summary-note">
          共 {session.steps.length} 步 · 看卡 {counts.previews} 次 · 首练 {counts.first} 次 · 重练 {counts.retries} 次
          {counts.personal > 0 && <><br />本轮含 {counts.personal} 个个人词，已计入新词或复习</>}
        </p>
        <ul className="summary-words">
          {words.map((w) => (
            <li key={w.id} className={session.graded[w.id] === Rating.Again ? "is-wrong" : ""}>
              <Illustration src={w.ref ? atlas.img(w.ref, "thumb") : null} word={w.word} topic={w.ref?.topic} />
              <span lang="en">{w.word}</span>
              <small>{!w.ref && "个人词 · "}{w.zh}</small>
            </li>
          ))}
        </ul>
        {(!readingCards || stats.total > 0) && <p className="summary-note">FSRS 已为作答过的词安排下次复习。答错的词，会更早回来。</p>}
        <div className="summary-actions">
          {wrong.length > 0 && (
            <button className="btn btn-ghost" onClick={again}>
              <RotateCcw size={18} /> 再练 {wrong.length} 个错词
            </button>
          )}
          {(!readingCards || stats.total > 0) && <button className="btn btn-ghost" onClick={() => shareSession(atlas, session)}>
            <Share2 size={18} /> 分享成绩卡
          </button>}
          <button className="btn btn-primary btn-xl" onClick={done} ref={(b) => b?.focus({ preventScroll: true })}>
            完成 <ArrowRight size={20} />
          </button>
        </div>
      </div>
    </div>
  );
}

/** Page-level shortcuts that ignore typing in inputs (except Enter, which forms handle). */
export function useKeys(map: Record<string, () => void>) {
  const ref = useRef(map);
  ref.current = map;
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || e.defaultPrevented ||
        document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      const t = e.target as HTMLElement;
      const typing = t.tagName === "INPUT" || t.tagName === "TEXTAREA";
      if (typing && !(e.key === "Enter" && (t as HTMLInputElement).readOnly)) return;
      if ((t.tagName === "BUTTON" || t.tagName === "SUMMARY") && (e.key === "Enter" || e.key === " ")) return;
      const fn = ref.current[e.key];
      if (fn) {
        e.preventDefault();
        fn();
      }
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);
}
