import { recordSentencePass } from "../courses/sentenceReviewState";
import { rememberVocabulary } from "../vocabulary/vocabulary";
import { useEffect, useId, useRef, useState } from "react";
import { openWord, useLocation } from "../../lib/router";
import { spellingCorrectSound as correctSound, createFeedbackSequence, playFile, preloadFiles } from "../../lib/sound";
import { CourseDictionary } from "../courses/CourseDictionary";
import type { WordRef } from "../../atlas/types";
import type { StudySentence } from "../courses/sentenceStudy";
import { reportLearningEvent } from "../../store/learningEvents";
import { sentenceIndex } from "../courses/identity";
import type { SpellingResult } from "../courses/studyStorage";
import { emptyRevisionTrial, observeRevision, type RevisionTrial } from "../courses/revisionDetection";
import { normalizeSpelling, sentenceReviewId, spellSlots, spellingWord, type SpellingIssue, type SpellingIssues } from "./ethanSpelling";

const completeSound = "ethan-complete.wav";
// The last 45 ms of the correct cue is its decay. Let it overlap the next cue.
const correctSpacing = 0.09;
const playFeedback = createFeedbackSequence();

interface Props {
  sentence: StudySentence;
  index: number;
  episodeId: string;
  words: ReadonlyMap<string, WordRef>;
  wordmap: Readonly<Record<string, string>>;
  started: boolean;
  active: boolean;
  sawOriginal: boolean;
  sound: boolean;
  revisionDetection: boolean;
  queued: boolean;
  start: () => void;
  replay: () => void;
  pause: () => void;
  remember?: (id: string) => void;
  recognize: () => void;
  complete: (result: SpellingResult, issues: SpellingIssues) => void;
  onIssue?: (slot: number, issue: SpellingIssue) => void;
  previous?: () => void;
  next?: () => void;
  nextLabel?: string;
}

export function EthanDictation({ sentence, index, episodeId, words, wordmap, started, active, sawOriginal, sound, revisionDetection, queued, start, replay, pause, remember, recognize, complete, onIssue, previous, next, nextLabel = "下一句" }: Props) {
  const { word: modal } = useLocation();
  const slots = spellSlots(sentence, episodeId, index);
  const reviewId = sentenceReviewId(episodeId, sentenceIndex(sentence, index));
  const shortcutsId = useId();
  const [position, setPosition] = useState(0);
  const [answer, setAnswer] = useState("");
  const [wrong, setWrong] = useState(false);
  const issues = useRef<SpellingIssues>({});
  const revisionTrials = useRef(new Map<number, RevisionTrial>());
  useEffect(() => { revisionTrials.current.clear(); }, [revisionDetection]);
  const [peekedSlot, setPeekedSlot] = useState<number>();
  const peekTimer = useRef<number>(undefined);
  const holdingPeek = useRef(false);
  const [localCard, setLocalCard] = useState<number>();
  const input = useRef<HTMLInputElement>(null);
  const nextButton = useRef<HTMLButtonElement>(null);
  const replayButton = useRef<HTMLButtonElement>(null);
  const finished = position === slots.length;
  const current = slots[position];

  useEffect(() => {
    if (active && sound) preloadFiles([correctSound, completeSound]);
  }, [active, sound]);

  useEffect(() => {
    if (modal || !started || !active) return;
    const target = finished ? nextButton.current : input.current;
    target?.focus({ preventScroll: true });
  }, [index, modal, started, active, position, finished]);

  useEffect(() => {
    const hideHeldHint = () => {
      if (!holdingPeek.current) return;
      holdingPeek.current = false;
      setPeekedSlot(undefined);
    };
    const releasePeek = (event: KeyboardEvent) => {
      if (event.code === "Backquote" || event.key === "·") hideHeldHint();
    };
    window.addEventListener("keyup", releasePeek);
    window.addEventListener("blur", hideHeldHint);
    return () => {
      window.removeEventListener("keyup", releasePeek);
      window.removeEventListener("blur", hideHeldHint);
      window.clearTimeout(peekTimer.current);
    };
  }, []);

  const flag = (slot: number, issue: SpellingIssue) => {
    const flags = issues.current[slot] ??= [];
    if (!flags.includes(issue)) {
      flags.push(issue);
      recordSentencePass(reviewId, false);
      const item = slots[slot];
      if (item) { const word = spellingWord(item.key, words, wordmap); rememberVocabulary({ word: word?.word ?? wordmap[item.key] ?? item.text, wordId: word?.id, course: episodeId, index: sentenceIndex(sentence, index), sentence: sentence.en, start: sentence.start, end: sentence.end, reason: issue }); }
      onIssue?.(slot, issue);
    }
  };

  const reveal = (slot: number, details: boolean, held = false) => {
    const item = slots[slot];
    if (!item) return;
    const word = spellingWord(item.key, words, wordmap);
    if (slot >= position) {
      flag(slot, details ? "lookup" : "peek");
      reportLearningEvent({ type: "word-help", wordId: word?.id,
        sentenceId: !queued && remember ? reviewId : undefined }, remember);
    }
    if (!details) {
      window.clearTimeout(peekTimer.current);
      setPeekedSlot(slot);
      holdingPeek.current = held;
      if (!held) peekTimer.current = window.setTimeout(() => setPeekedSlot(undefined), 1200);
      input.current?.focus();
      return;
    }
    window.clearTimeout(peekTimer.current);
    setPeekedSlot(undefined);
    pause();
    if (word) {
      openWord(word.id);
    } else {
      setLocalCard(slot);
    }
  };

  const submit = (raw: string) => {
    if (!current || !raw.trim()) return;
    if (normalizeSpelling(raw) !== current.key) {
      const firstWrong = !issues.current[position]?.includes("wrong");
      flag(position, "wrong");
      if (firstWrong) reportLearningEvent({ type: "word-missed", wordId: spellingWord(current.key, words, wordmap)?.id,
        sentenceId: !queued && remember ? reviewId : undefined }, remember);
      setWrong(true);
      input.current?.select();
      return;
    }
    window.clearTimeout(peekTimer.current);
    setPeekedSlot(undefined);
    setAnswer("");
    setWrong(false);
    const isComplete = position + 1 === slots.length;
    setPosition(position + 1);
    if (isComplete) pause();
    if (sound) {
      if (isComplete) void playFile(completeSound, 0.85);
      else playFeedback(correctSound, 0.85, correctSpacing);
    }
    if (isComplete) {
      const usedHelp = Object.values(issues.current).some((flags) => flags.some((issue) => issue === "peek" || issue === "lookup"));
      complete(sawOriginal ? "original" : usedHelp ? "hint" : Object.keys(issues.current).length ? "corrected" : "independent", issues.current);
    }
  };

  const typeAnswer = (value: string) => {
    if (value.endsWith("、")) {
      setAnswer(value.slice(0, -1));
      recognize();
      return;
    }
    if (revisionDetection && current) {
      const next = observeRevision(revisionTrials.current.get(position) ?? emptyRevisionTrial(), value, current.key);
      revisionTrials.current.set(position, next);
      if (next.discarded.size >= 2 && !issues.current[position]?.includes("revised")) {
        flag(position, "revised");
        reportLearningEvent({ type: "word-missed", wordId: spellingWord(current.key, words, wordmap)?.id,
          sentenceId: !queued && remember ? reviewId : undefined }, remember);
      }
    }
    if (current && (normalizeSpelling(value) === current.key || /\s$/.test(value))) {
      submit(value);
      return;
    }
    setWrong(false);
  };

  return (
    <div className="ethan-dictation">
      <form onSubmit={(event) => {
        event.preventDefault();
        if (finished) next?.();
        else submit(answer);
      }}>
        <div className="ethan-spell-stage">
          <ol className="ethan-spell-slots" aria-label="听写词格">
            {slots.map((slot, i) => {
              const solved = i < position;
              const activeSlot = i === position;
              const showHint = active && activeSlot && peekedSlot === i;
              const label = "第 " + (i + 1) + " 个词";
              return <li key={slot.id} style={{ width: Math.max(4, Math.min(slot.key.length + 2, 16)) + "ch" }}>
                {started && showHint && <span className="ethan-spell-hint" role="status" lang="en">{slot.text}</span>}
                {started && activeSlot ? (
                  <input ref={input} className="ethan-spell-slot is-current" type="text" lang="en"
                    autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false}
                    aria-label="输入当前单词" aria-describedby={shortcutsId} aria-invalid={wrong}
                    value={answer}
                    onDoubleClick={() => reveal(i, true)}
                    onKeyDown={(event) => {
                      if (event.nativeEvent.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
                      if (event.key === " " || event.key === "Enter") {
                        event.preventDefault();
                        submit(answer);
                      } else if (event.key === "Tab") {
                        event.preventDefault();
                        if (!event.repeat) replay();
                      } else if (event.code === "Backquote" || event.key === "·") {
                        event.preventDefault();
                        if (!event.repeat) reveal(position, false, true);
                      } else if (event.key === "Escape") {
                        event.preventDefault();
                        replayButton.current?.focus();
                      }
                    }}
                    onChange={(event) => {
                      const value = event.target.value;
                      setAnswer(value);
                      if (!(event.nativeEvent as InputEvent).isComposing) typeAnswer(value);
                    }}
                    onCompositionEnd={(event) => typeAnswer(event.currentTarget.value)} />
                ) : (
                  <button type="button" lang="en"
                    className={"ethan-spell-slot" + (solved ? " is-correct" : activeSlot ? " is-current" : "")}
                    aria-label={solved ? label + " " + slot.text : label}
                    onDoubleClick={() => reveal(i, true)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") { event.preventDefault(); reveal(i, true); }
                    }}>
                    {solved ? slot.text : ""}
                  </button>
                )}
              </li>;
            })}
          </ol>
          <p className="ethan-spell-feedback" role="status">
            {wrong ? "这个词还没拼对，再试一次。" : ""}
          </p>
        </div>
        <p id={shortcutsId} className="ethan-spell-shortcuts">
          <span><kbd>Tab</kbd> 重听</span>
          <span><kbd>·</kbd> 按住偷瞄</span>
          <span><kbd>、</kbd> 认识整句</span>
          <span><kbd>Esc</kbd> 离开词格</span>
          <span><kbd>Enter</kbd> {started ? `确认单词 / 完成后${nextLabel}` : "开始听写"}</span>
        </p>
        <div className="scene-listening-actions ethan-spell-footer">
          {remember && <button className="btn btn-ghost" type="button" disabled={!previous} onClick={previous}>上一句</button>}
          {!started ? <button className="btn btn-primary" type="button" onClick={start}>开始听写</button> : (
            <button ref={replayButton} className="btn btn-ghost" type="button" onClick={() => {
              replay();
              (finished ? nextButton.current : input.current)?.focus();
            }}>重听</button>
          )}
          {started && !finished && <>
            <button type="button" className="btn btn-ghost" onClick={() => reveal(position, false)}>偷瞄</button>
            <button type="button" className="btn btn-ghost" onClick={() => reveal(position, true)}>查当前词</button>
            <button type="submit" className="btn btn-ghost ethan-spell-submit" disabled={!answer.trim()}>确认单词</button>
          </>}
          {finished && remember && <button className="btn btn-ghost" type="button" disabled={queued}
            onClick={() => remember(reviewId)}>{queued ? "整句已加入复习" : "加入整句复习"}</button>}
          {(remember || next) && <button ref={nextButton} className={"btn " + (finished ? "btn-primary" : "btn-ghost")} type="button"
            disabled={!next} onClick={next}>{nextLabel}</button>}
        </div>
      </form>
      {localCard !== undefined && (
        <div className="ethan-definition" aria-label="当前词卡">
          <div>
            <strong lang="en">{slots[localCard].text}</strong>
            <p lang="en">{slots[localCard].prompt}</p>
            <CourseDictionary source={{ course: episodeId, index: sentenceIndex(sentence, index), sentence: sentence.en, start: sentence.start, end: sentence.end }} key={localCard} word={wordmap[slots[localCard].key] ?? slots[localCard].key}
              auto onClose={() => { setLocalCard(undefined); requestAnimationFrame(() => input.current?.focus()); }} />
            <button type="button" className="scene-word" onClick={() => { setLocalCard(undefined); input.current?.focus(); }}>关闭词卡</button>
          </div>
        </div>
      )}
    </div>
  );
}
