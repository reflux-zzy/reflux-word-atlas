import { recordActivity } from "../../lib/activity";
import { recordSentencePass, sentenceState, SENTENCE_REPLAY_LIMIT } from "./sentenceReviewState";
import { studyKeys, loadKnownWords, saveStudyValue, type SpellingResult } from "./studyStorage";
import { sentenceIndex, loadCoursePosition, saveCoursePosition, loadCourseResults, saveCourseResults } from "./progressIdentity";
import { useEffect, useEffectEvent, useId, useMemo, useRef, useState } from "react";
import { useAtlas } from "../../atlas/context";
import { REVEAL_KEYS } from "../../lib/revealShortcut";
import { play as playSpeech } from "../../lib/audio";
import { openWord } from "../../lib/router";
import { store, useStore } from "../../store/store";
import { setManualKnown, setContextKnown, wordStatus } from "../../store/wordStatus";
import { independentWords, reportLearningEvent } from "../../store/learningEvents";
import { escapeRegex, type EthanCard, type Vocabulary } from "./ethanVocabulary";
import type { AudioRange, StudySentence } from "./sentenceStudy";
import { linkedWords } from "./ethanLibrary";
import { EthanDictation } from "../dictation/EthanDictation";
import { CourseDictionary } from "./CourseDictionary";
import { CompletedSentenceHistory } from "./CompletedSentenceHistory";
import { REVISION_RULE } from "./revisionDetection";
import { toast } from "../../ui/Toast";
import { recordIssues, StudySummary, studyTime, useStudyStats } from "./studyStats";
import { sentenceReviewId, sentenceReviewKey, spellSlots, spellingWord, type SpellingIssue, type SpellingIssues } from "../dictation/ethanSpelling";

const KNOWN_KEY = studyKeys.known;
const loadKnown = loadKnownWords;

export interface EthanStudyProps {
  episodeId: string;
  wordmap: Readonly<Record<string, string>>;
  sentences: StudySentence[];
  reviewCards: ReadonlyMap<string, EthanCard>;
  showChinese: boolean;
  toggleChinese: () => void;
  play: (range: AudioRange & { en: string }) => Promise<void>;
  pause: () => void;
  toggleReview: (id: string) => void;
  remember: (id: string) => void;
  linkedReviewBeforeCompletion?: boolean;
}


interface Props extends EthanStudyProps {
  active: boolean;
  review?: {
    index: number;
    started: boolean;
    remainingInGroup?: number;
    onComplete: (clean: boolean, detail: { independent: boolean; words: number; issues: SpellingIssues }) => void;
    onIssue?: (slot: number, issue: SpellingIssue) => void;
    onReplay?: () => void;
    onNext: () => void;
  };
}

export function EthanSentenceStudy({ episodeId, active, wordmap, sentences, reviewCards, showChinese, toggleChinese, play, pause, toggleReview, remember, review, linkedReviewBeforeCompletion = true }: Props) {
  const atlas = useAtlas();
  const { accent, autoplay } = useStore((state) => state.settings);
  const saved = useStore((state) => state.progress.ethanCards);
  const progress = useStore((state) => state.progress);
  const [studyIndex, setIndex] = useState(() => loadCoursePosition(episodeId, sentences));
  const index = review?.index ?? studyIndex;
  const headingId = useId();
  const [expanded, setExpanded] = useState<string>();
  const [contextLookup, setContextLookup] = useState<string>();
  const [known, setKnown] = useState(loadKnown);
  const [saveError, setSaveError] = useState(false);
  const [undo, setUndo] = useState<string[]>([]);
  const [wordsMode, setWordsMode] = useState(false);
  const [started, setStarted] = useState(review?.started ?? false);
  const [sawOriginal, setSawOriginal] = useState(false);
  const [result, setResult] = useState<SpellingResult>();
  const [attempt, setAttempt] = useState(0);
  const [issues, setIssues] = useState<SpellingIssues>({});
  const attemptReplays = useRef(0);
  useEffect(() => { attemptReplays.current = 0; }, [index]);
  const replayCounts = useRef(new Map<string, number>());
  const soundSetting = useStore((state) => state.settings.sfx);
  const revisionDetection = useStore((state) => state.settings.revisionDetection);
  const [showRevisionRule, setShowRevisionRule] = useState(false);
  const [sound, setSound] = useState(soundSetting);
  const [summary, setSummary] = useState(false);
  const group = sentences[index]?.group ?? "";
  const { stats, totalStats, update: updateStats } = useStudyStats(group, !review && active && started && !result && !wordsMode && !summary);
  const [previous, setPrevious] = useState(() => loadCourseResults(episodeId, sentences));
  const byWord = useMemo(() => new Map(atlas.words.map((word) => [word.word.toLowerCase(), word])), [atlas]);
  const panel = useRef<HTMLElement>(null);
  const wordCards = useRef<HTMLDivElement>(null);
  const onShortcut = useEffectEvent((event: KeyboardEvent) => {
    if (!active || summary || !panel.current || event.defaultPrevented || event.repeat || event.isComposing ||
        event.ctrlKey || event.metaKey || event.altKey ||
        document.querySelector('[role="dialog"][aria-modal="true"]')) return;
    const target = event.target;
    if (!(target instanceof HTMLElement) || (target !== document.body && target !== document.documentElement &&
        !panel.current.contains(target))) return;
    const recognizeKey = event.key === "、" ||
      (!event.shiftKey && (event.code === "Backslash" || event.key === "\\"));
    if (recognizeKey && (!target.closest("input, textarea, select, [contenteditable]") ||
        target.matches("input.ethan-spell-slot"))) {
      event.preventDefault();
      recognizeSentence();
    } else if (event.key === "Enter" && canSpell && !started && !wordsMode &&
        !target.closest("button, a, input, textarea, select, summary, [contenteditable]")) {
      event.preventDefault();
      startDictation();
    }
  });
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => onShortcut(event);
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, []);

  useEffect(() => {
    if (!active || !result) return;
    wordCards.current?.scrollIntoView({ block: "start", behavior: "instant" });
  }, [result, active]);
  useEffect(() => {
    if (summary) panel.current?.scrollIntoView({ block: "start", behavior: "instant" });
  }, [summary]);

  const sentence = sentences[index];
  if (!sentence) return null;
  const reviewId = sentenceReviewId(episodeId, sentenceIndex(sentence, index));
  const queued = Object.keys(saved).some((id) => sentenceReviewKey(id) === reviewId);
  const otherWords = linkedWords(sentence, byWord, wordmap, atlas.id, episodeId, sentenceIndex(sentence, index));
  const wordIds = new Map([...sentence.vocabulary, ...otherWords].map((term) => [
    term.id, byWord.get(term.headword ?? term.text.toLowerCase())?.id,
  ]));
  const mastered = new Set(progress.ngslKnown);
  const contextKnown = new Set(progress.contextKnown);
  const manual = (id: string, wordId = wordIds.get(id)) => known.has(id) || (!!wordId && mastered.has(wordId));
  const isRecognized = (id: string) => manual(id) || contextKnown.has(wordIds.get(id) ?? "");
  const visible = sentence.vocabulary.filter(({ id }) => !isRecognized(id));
  const visibleWords = otherWords.filter(({ id }) => !isRecognized(id));
  const hidden = [...sentence.vocabulary, ...otherWords].filter(({ id }) => isRecognized(id));
  const slots = spellSlots(sentence, episodeId, index);
  const canSpell = slots.length > 0;
  const showAnswers = !canSpell || wordsMode || !!result;
  const sentenceIds = new Set([
    ...sentence.vocabulary.map(({ id }) => id),
    ...otherWords.map(({ id }) => id),
    ...slots.map(({ key }) => {
      const word = spellingWord(key, byWord, wordmap);
      const id = word ? "atlas:" + atlas.id + ":" + word.id : "text:" + (wordmap[key] ?? key);
      if (word) wordIds.set(id, word.id);
      return id;
    }),
  ]);
  const unmarked = [...sentenceIds].filter((id) => !manual(id));
  const previousResult = previous[index];
  const complete = (nextResult: SpellingResult, issues: SpellingIssues) => {
    if (attemptReplays.current >= SENTENCE_REPLAY_LIMIT && nextResult === "independent") nextResult = "hint";
    setResult(nextResult);
    setIssues(issues);
    const clean = nextResult === "independent" && Object.keys(issues).length === 0 && attemptReplays.current < SENTENCE_REPLAY_LIMIT;
    recordActivity(a=>{a.sentences++;a.spelled+=slots.length;if(clean)a.clean++;});
    recordSentencePass(reviewId, clean, issues);
    const independent = independentWords(
      slots.map(({ key }) => spellingWord(key, byWord, wordmap)?.id), issues,
      nextResult === "original" || attemptReplays.current >= SENTENCE_REPLAY_LIMIT,
    );
    if (independent.length) reportLearningEvent({ type: "independent-words", wordIds: independent });
    if (review) {
      review.onComplete(clean, { independent: clean, words: slots.length, issues });
      return;
    }
    updateStats((stats) => {
      const next = recordIssues(stats, index, issues);
      return { ...next, completed: { ...next.completed, [index]: next.completed[index] ?? {
        independent: nextResult === "independent", words: slots.length,
      } } };
    });
    if (!sentences[index + 1] || sentences[index + 1].group !== group) {
      setSummary(true);
    }
    const next = { ...previous, [index]: nextResult };
    setPrevious(next);
    saveCourseResults(episodeId, sentences, next);
  };

  const startDictation = () => {
    setStarted(true);
    void play(sentence);
  };

  const replaySentence = () => {
    attemptReplays.current++;
    if (attemptReplays.current === SENTENCE_REPLAY_LIMIT) recordSentencePass(reviewId, false);
    void play(sentence);
    review?.onReplay?.();
    if (!review) updateStats((stats) => ({ ...stats, replays: stats.replays + 1 }));
    if (review || queued || sentenceState(reviewId).status === "removed") return;
    const count = attemptReplays.current;
    replayCounts.current.set(reviewId, count);
    if (reportLearningEvent({ type: "sentence-replayed", sentenceId: reviewId, count, queued }, remember)) {
      toast("这句已重听 5 次，已加入整句复习");
    }
  };

  const changeSentence = (next: number, autoplay = false) => {
    pause();
    setSummary(false);
    if (result && autoplay) panel.current?.scrollIntoView({ block: "start", behavior: "instant" });
    setIndex(next);
    saveCoursePosition(episodeId, sentences, next);
    setExpanded(undefined);
    setResult(undefined);
    setIssues({});
    setSawOriginal(wordsMode);
    setStarted(autoplay && !wordsMode);
    if (autoplay) void play(sentences[next]);
  };

  const mark = (ids: string[], isKnown: boolean, explicitWordId?: string) => {
    const mapped = new Set(ids.map((id) => explicitWordId ?? wordIds.get(id)).filter((id): id is string => !!id));
    store.progress((current) => setManualKnown(current, [...mapped], isKnown));
    // Merge with the latest saved set in case another tab marked a sense too.
    const next = saveError ? new Set(known) : loadKnown();
    const added = ids.filter((id) => !manual(id, explicitWordId ?? wordIds.get(id)));
    for (const id of ids) {
      if (isKnown && !explicitWordId && !wordIds.get(id)) next.add(id);
      else next.delete(id);
    }
    setSaveError(!saveStudyValue(KNOWN_KEY, [...next]));
    setKnown(next);
    setUndo(isKnown ? added : []);
    setExpanded(undefined);
  };

  const recognizeSentence = () => {
    if (unmarked.length > 0) mark(unmarked, true);
  };

  type Term = (Vocabulary & { reviewId?: string }) | (typeof otherWords)[number];
  const placed = [...sentence.vocabulary, ...otherWords].map((term: Term) => {
    const pattern = new RegExp("\\b" + escapeRegex(term.text) + "\\b", "gi");
    const ranges = Array.from(sentence.en.matchAll(pattern));
    const flags = new Set<SpellingIssue>();
    slots.forEach((slot, index) => {
      if (ranges.some((match) => match.index <= slot.start && slot.start < match.index + match[0].length)) {
        issues[index]?.forEach((issue) => flags.add(issue));
      }
    });
    return { term, start: ranges[0]?.index ?? Infinity, flags: [...flags] };
  });
  if (result) {
    for (const [index, flags] of Object.entries(issues)) {
      const slot = slots[Number(index)];
      if (!slot || placed.some(({ term }) => new RegExp("\\b" + escapeRegex(term.text) + "\\b", "gi")
        .test(sentence.en.slice(slot.start, slot.start + slot.text.length))) ||
        placed.some(({ start, term }) => start <= slot.start && slot.start < start + term.text.length)) continue;
      const word = spellingWord(slot.key, byWord, wordmap);
      placed.push({
        term: { id: word ? "atlas:" + atlas.id + ":" + word.id : "text:" + slot.key,
          text: slot.text, meaning: "", headword: word?.word.toLowerCase() },
        start: slot.start, flags,
      });
    }
  }
  placed.sort((a, b) => Number(b.flags.length > 0) - Number(a.flags.length > 0) || a.start - b.start);
  let groupEnd = index + 1;
  while (sentences[groupEnd]?.group === group) groupEnd++;
  const endOfGroup = groupEnd === index + 1;
  const remainingInGroup = groupEnd - index - (result ? 1 : 0);
  const nextSentence = () => {
    if (!review && result && endOfGroup) {
      pause();
      setSummary(true);
    } else if (index + 1 < sentences.length) changeSentence(index + 1, true);
  };

  const dictionarySource = { course: episodeId, index: sentenceIndex(sentence, index), sentence: sentence.en, start: sentence.start, end: sentence.end };
  const renderCard = (term: Term, isKnown: boolean, flags: SpellingIssue[] = []) => {
    const { id, text } = term;
    const linkedWord = "word" in term && !!term.word;
    const word = "word" in term ? term.word : byWord.get(term.headword ?? text.toLowerCase());
    const image = word ? atlas.img(word) : null;
    const isExpanded = !linkedWord && expanded === id;
    const reviewId = term.reviewId ?? id;
    const added = Object.hasOwn(saved, reviewId);
    const confirmed = manual(id, word?.id);
    const openDetail = () => {
      if (!word) return;
      pause();
      openWord(word.id);
    };

    return (
      <li key={id} className={linkedWord ? "ethan-linked-card" : "ethan-featured-card"}>
        {flags.length > 0 && <div className="ethan-spell-flags">{flags.map((flag) =>
          <span key={flag}>{flag === "wrong" ? "拼错过" : flag === "peek" ? "偷瞄过" : flag === "revised" ? "多次删改" : "查过词"}</span>)}</div>}
        <button className="ethan-term" type="button" lang="en"
          aria-expanded={linkedWord ? undefined : isExpanded}
          onClick={linkedWord ? openDetail : () => {
            setExpanded(isExpanded ? undefined : id);
            if (autoplay) {
              pause();
              const recording = word && word.word.toLowerCase() === text.toLowerCase() ? atlas.audio(word, accent) : null;
              void playSpeech(recording, text, accent, 1, undefined, undefined, undefined, false, true);
            }
          }}>
          {image && <img src={image} alt="" loading={isKnown ? "lazy" : undefined} />}
          <span>{text}</span>
        </button>
        {word && wordStatus(progress, word.id) === "语境已会" &&
          <button type="button" className="scene-word" title="取消语境已会" aria-label={`取消语境已会 ${text}`}
            onClick={() => store.progress((current) => setContextKnown(current, [word.id], false))}>语境已会</button>}
        <button className="chip-btn ethan-known-button" type="button" onClick={() => mark([id], !confirmed, word?.id)}
          aria-label={`${confirmed ? "恢复" : "认识"} ${text}`}>{confirmed ? "恢复" : "认识"}</button>
        {linkedWord && (linkedReviewBeforeCompletion || !!result) && !isKnown && reviewCards.has(reviewId) &&
          <button className="scene-word ethan-linked-review" type="button" aria-pressed={added}
            aria-label={(added ? "移出复习 " : "加入复习 ") + text}
            onClick={() => toggleReview(reviewId)}>{added ? "已加入复习 · 移出" : "加入复习"}</button>}
        {!linkedWord && isExpanded && <div className="ethan-definition">
          <div>
            {term.meaning && <p lang="en">{term.meaning}</p>}
            <div className="scene-listening-actions">
              {word ? <button className="scene-word" type="button" onClick={openDetail}>看词光卡片 · {word.word}</button>
                : <CourseDictionary source={dictionarySource} word={term.headword ?? text} onOpen={pause} />}
              {reviewCards.has(reviewId) && <button className="scene-word" type="button" aria-pressed={added}
                onClick={() => toggleReview(reviewId)}>{added ? "已加入复习 · 移出" : "加入复习"}</button>}
            </div>
          </div>
        </div>}
      </li>
    );
  };
  return (
    <section ref={panel} className="panel scene-listening ethan-sentence-study" aria-label={group + " · 听句拼写"}>
      {summary && <StudySummary group={group} stats={stats} cumulative={totalStats} cumulativeTotal={sentences.length}
        total={sentences.filter((item) => item.group === group).length}
        onContinue={endOfGroup && result && index + 1 < sentences.length ? () => changeSentence(index + 1, true) : undefined}
        closeLabel={result ? "返回本句词卡" : "继续本句练习"}
        onClose={() => setSummary(false)} />}
      <div hidden={summary}>
      <header className="ethan-sentence-header">
        <h2 id={headingId}>
          {sentence.group} · {index + 1} / {sentences.length}
          {review ? ` · 本段待复习还剩 ${review.remainingInGroup ?? 0} 句` : ` · 本段还剩 ${remainingInGroup} 句`}
        </h2>
        {!review && <span className="ethan-study-timer" aria-label="本段专注用时">◷ {studyTime(stats.seconds)} · 已完成 {Object.keys(stats.completed).length} 句</span>}
        {!review && <button className="btn btn-ghost" type="button" onClick={() => { pause(); setSummary(true); }}>查看成果</button>}
        {(!canSpell || wordsMode) && <div className="scene-listening-actions">
          <button className="btn btn-ghost" type="button" disabled={index === 0} onClick={() => changeSentence(index - 1)}>上一句</button>
          <button className="btn btn-primary" type="button" disabled={index === sentences.length - 1}
            onClick={() => changeSentence(index + 1, true)}>下一句</button>
        </div>}
      </header>
      {!review && !wordsMode && <CompletedSentenceHistory sentences={sentences} completed={previous} current={index}
        showChinese={showChinese} toggleChinese={toggleChinese} onPlay={(sentence) => void play(sentence)}
        onLookup={(id) => { pause(); openWord(id); }} onUnknown={(word) => { pause(); setContextLookup(word); }} />}
      {canSpell && <div className="scene-listening-actions ethan-spell-modes">
        {!review && <><button className="chip-btn" type="button" aria-pressed={!showAnswers} onClick={() => {
          setWordsMode(false);
          if (result) {
            setAttempt((n) => n + 1);
            setResult(undefined);
            setIssues({});
            setSawOriginal(true);
            setStarted(false);
          }
        }}>听句拼写</button>
        <button className="chip-btn" type="button" aria-pressed={showAnswers} onClick={() => {
          pause();
          setWordsMode(true);
          if (!result) setSawOriginal(true);
        }}>看原文和词卡</button></>}
        {!wordsMode && <label className="ethan-spell-sound"><input type="checkbox" checked={sound}
          onChange={(event) => setSound(event.target.checked)} /> 答题音效</label>}
        {!wordsMode && <div className="ethan-spell-revision">
          <label title={REVISION_RULE}><input type="checkbox" checked={revisionDetection}
            onChange={(event) => store.settings({ revisionDetection: event.target.checked })} /> 删改识别</label>
          <button type="button" className="scene-word" aria-label="删改识别规则" title={REVISION_RULE}
            aria-expanded={showRevisionRule} onClick={() => setShowRevisionRule((value) => !value)}>ⓘ</button>
        </div>}
      </div>}
      {showRevisionRule && !wordsMode && <p className="ngsl-count" role="note">{REVISION_RULE}</p>}
      {canSpell && <div hidden={wordsMode}><EthanDictation key={index + ":" + attempt}
        sentence={sentence} index={index} episodeId={episodeId} words={byWord} wordmap={wordmap}
        started={started} active={active && !wordsMode && !summary} sawOriginal={sawOriginal} sound={sound} revisionDetection={revisionDetection} queued={queued}
        start={startDictation} replay={replaySentence}
        pause={pause} remember={review ? undefined : remember} recognize={recognizeSentence} complete={complete}
        onIssue={review ? review.onIssue : (slot, issue) => updateStats((stats) => recordIssues(stats, index, { [slot]: [issue] }))}
        previous={index > 0 ? () => changeSentence(index - 1) : undefined}
        next={review ? result && review.onNext : index + 1 < sentences.length || !!result ? nextSentence : undefined}
        nextLabel={review ? "继续复习" : endOfGroup && result ? "查看本段成果" : undefined} /></div>}
      {!review && canSpell && previousResult && <p className="ngsl-count" role="status">
        最近一次：{previousResult === "independent" ? "独立拼完" : previousResult === "hint" ? "提示后完成" : previousResult === "corrected" ? "自行纠错后完成" : "看过原文后完成"}
      </p>}
      {showAnswers && <p className="ethan-review-sentence" lang="en">{sentence.en}</p>}
      {showAnswers && showChinese && sentence.zh && <p className="ngsl-count" lang="zh-CN">{sentence.zh}</p>}
      <div className="scene-listening-actions">
        {showAnswers && <button className="btn btn-ghost" type="button" onClick={replaySentence}>听本句</button>}
        {showAnswers && <button className="btn btn-ghost" type="button" aria-pressed={showChinese} onClick={toggleChinese}>
          {showChinese ? "隐藏中文" : "显示中文"} <kbd>{REVEAL_KEYS}</kbd>
        </button>}
        {showAnswers && sentenceIds.size > 0 && <button className="btn btn-ghost" type="button"
          disabled={unmarked.length === 0} onClick={recognizeSentence} aria-keyshortcuts="、">
          {unmarked.length ? "认识整句" : "整句已认识"}
        </button>}
        {!review && <label className="ethan-jump ethan-sentence-jump">
          跳到
          <select value={sentence.group} onChange={(event) => {
            const next = sentences.findIndex(({ group }) => group === event.target.value);
            if (next >= 0) changeSentence(next);
          }}>
            {[...new Set(sentences.map(({ group }) => group))].map((group) => <option key={group}>{group}</option>)}
          </select>
        </label>}
      </div>
      {saveError && <p role="alert">浏览器暂时无法保存已认识的词。</p>}
      {!showAnswers && sentenceIds.size > 0 && !unmarked.length && <p className="ngsl-count" role="status">
        整句已认识 {undo.length > 0 && <button className="scene-word" type="button" onClick={() => mark(undo, false)}>撤销上次标记</button>}
      </p>}
      {showAnswers && <div ref={wordCards} className="ethan-sentence-words">
        <div className="ethan-sentence-header">
          <h2>本句词卡</h2>
          {undo.length > 0 && <button className="scene-word" type="button" onClick={() => mark(undo, false)}>撤销上次标记</button>}
        </div>
        {(!result ? visible.length === 0 && visibleWords.length === 0 : placed.length === 0) &&
          <p className="ngsl-count">{hidden.length ? "本句词卡都已认识。" : "本句暂无关联词卡。"}</p>}
        {(result ? placed.length > 0 : visible.length > 0 || visibleWords.length > 0) &&
          <ul className="ethan-sentence-cards" aria-label="本句关联词">
            {(result ? placed : placed.filter(({ term }) => !isRecognized(term.id)))
              .map(({ term, flags }) => renderCard(term, isRecognized(term.id), flags))}
          </ul>}
        {!result && hidden.length > 0 && <details key={index} className="ethan-sentence-more">
          <summary>已认识（{hidden.length}）</summary>
          <ul className="ethan-sentence-cards" aria-label="本句已认识词卡">
            {hidden.map((term) => renderCard(term, true))}
          </ul>
        </details>}
      </div>}
      </div>
      {contextLookup && <CourseDictionary source={dictionarySource} key={contextLookup} word={contextLookup} auto onClose={() => setContextLookup(undefined)} />}
    </section>
  );
}
