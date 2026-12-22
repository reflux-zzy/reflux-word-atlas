import { buildMixedSession } from "../../store/contextReview";
import { useSources } from "../../ui/WordSources";
import { RotateCcw, X } from "lucide-react";
import { saveStudyValue } from "./studyStorage";
import { quickResult, quickRoundNumber, resultKey, roundKey, quickQueue, sentenceState, setSentenceState } from "./sentenceReviewState";
import { useEffect, useState } from "react";
import { useAtlas } from "../../atlas/context";
import { go } from "../../lib/router";
import { knownWordIds } from "../../store/wordStatus";
import { EthanWordGame } from "../dictation/EthanWordGame";
import { EthanSentenceStudy, type EthanStudyProps } from "./EthanSentenceStudy";
import { formatInterval, Rating, review, type Grade } from "../../store/srs";
import { store, useStore, type Progress } from "../../store/store";
import { sentenceReviewId, sentenceReviewKey } from "../dictation/ethanSpelling";
import { sentenceIndex } from "./identity";
import { recordIssues, StudySummary, studyTime, useStudyStats } from "./studyStats";
import { toast } from "../../ui/Toast";

const outcomeLabels = { correct: "独立拼对", wrong: "拼错或删改", help: "借助提示、原文或多次重听" };

export function EthanReview({ study, onRoundChange, showMixedReview = true, series = "Ethan" }: {
  study: EthanStudyProps;
  series?: string;
  showMixedReview?: boolean;
  onRoundChange: (active: boolean) => void;
}) {
  const cards = study.reviewCards;
  const onStart = study.pause;
  const atlas = useAtlas();
  const contextSources = useSources();
  const saved = useStore((state) => state.progress.ethanCards);
  const progress = useStore((state) => state.progress);
  const activeSession = useStore((state) => state.progress.session);
  const [game, setGame] = useState<"wordle" | "crossword">();
  const [statusFilter, setStatusFilter] = useState("active");
  const [managing, setManaging] = useState(false);
  const [now, setNow] = useState(Date.now);
  const [round, setRound] = useState<string[]>();
  const [playedId, setPlayedId] = useState<string>();
  const [revealedId, setRevealedId] = useState<string>();
  const [removed, setRemoved] = useState<{ id: string; entries: Progress["ethanCards"] }>();
  const [summary, setSummary] = useState(false);
  const [segmentBreak, setSegmentBreak] = useState<string>();
  const [ended, setEnded] = useState(false);
  const [planned, setPlanned] = useState<string[]>([]);
  const [completedId, setCompletedId] = useState<string>();

  useEffect(() => {
    const update = () => setNow(Date.now());
    const timer = window.setInterval(update, 15000);
    window.addEventListener("focus", update);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", update);
    };
  }, []);

  const members = new Map<string, string[]>();
  const schedules = new Map<string, Progress["ethanCards"][string]>();
  const savedEntries = Object.entries(saved).filter(([id]) => cards.has(id));
  for (const [id, state] of savedEntries) {
    const key = sentenceReviewKey(id) ?? id;
    const group = members.get(key) ?? [];
    group.push(id);
    members.set(key, group);
    const earliest = schedules.get(key);
    if (!schedules.has(key) || (state?.due ?? 0) < (earliest?.due ?? 0)) schedules.set(key, state);
  }
  const allEntries = [...schedules].filter(([id]) => !sentenceReviewKey(id) || sentenceState(id).status !== "removed");
  const available = allEntries.filter(([id]) => !sentenceReviewKey(id) || sentenceState(id).status === "active");
  const roundNumber = quickRoundNumber(study.episodeId);
  const quick = quickQueue(study.sentences.map((s, i) =>
    sentenceReviewId(study.episodeId, sentenceIndex(s, i))).filter(key => schedules.has(key)), sentenceState, roundNumber);
  const [quickRound, setQuickRound] = useState(0);
  const displayed = allEntries.filter(([id]) => {
    if (statusFilter === "all") return true;
    if (statusFilter === "retry") return quick.retry.includes(id);
    const state = sentenceReviewKey(id) ? sentenceState(id) : undefined;
    if (statusFilter.startsWith("errors-")) {
      return (state?.history?.mistakes ?? 0) >= Number(statusFilter.slice(7));
    }
    return (state?.status ?? "active") === statusFilter;
  });
  const due = available.filter(([, state]) => !state || state.due <= now);
  const spellingDue = due.filter(([id]) => id.startsWith("dictation-"));
  const byWord = new Map(atlas.words.map((word) => [word.word.toLowerCase(), word.id]));
  const known = knownWordIds(progress);
  const mixed = [...new Set(savedEntries.flatMap(([id]) => {
    const item = cards.get(id)!;
    const wordId = byWord.get(item.headword ?? item.text.toLowerCase());
    return wordId && !known.has(wordId) ? [wordId] : [];
  }))];
  const puzzles = new Map<string, string>();
  for (const [id] of savedEntries) {
    const item = cards.get(id)!;
    const answer = item.text.toLowerCase();
    if (/^[a-z]{3,14}$/.test(answer) && !puzzles.has(answer)) {
      puzzles.set(answer, item.prompt);
    }
  }
  const puzzleWords = [...puzzles].map(([answer, clue]) => ({ answer, clue }));
  const nextDue = Math.min(...available.map(([, state]) => state?.due ?? now));
  const id = round?.find((id) => members.has(id));
  const reviewing = id !== undefined;
  const statGroup = quickRound ? "快速巩固" : id && sentenceReviewKey(id) ? study.sentences.find((s, i) => sentenceIndex(s, i) === Number(id.split("-").at(-1)))?.group ?? "听写" : "词语复习";
  const { stats, totalStats, update: updateStats, reset: resetStats } = useStudyStats(statGroup, reviewing && !summary && completedId !== id);
  useEffect(() => {
    onRoundChange(reviewing || summary);
  }, [onRoundChange, reviewing, summary]);
  const card = id ? cards.get(id) : undefined;
  const revealed = id === revealedId;
  const indexFor = (id: string) => study.sentences.findIndex((sentence, index) => sentenceIndex(sentence, index) === Number(id.split("-").at(-1)));
  const spellingIndex = id && sentenceReviewKey(id) ? indexFor(id) : undefined;
  const word = card?.headword && atlas.words.find((entry) => entry.word.toLowerCase() === card.headword);
  const image = revealed && word ? atlas.img(word, "thumb") : null;

  const playItem = (id?: string) => {
    if (!id || !sentenceReviewKey(id)) return;
    const sentence = study.sentences[indexFor(id)];
    if (!sentence) return;
    setPlayedId(id);
    void study.play(sentence);
  };

  const advance = (id: string) => {
    onStart();
    if (!round) return;
    const rest = round?.filter((entry) => entry !== id);
    setRound(rest);
    setCompletedId(undefined);
    setRevealedId(undefined);
    const next = rest?.find((entry) => members.has(entry));
    if (!next) {
      setEnded(true);
      setSummary(true);
    } else {
      const currentIndex = sentenceReviewKey(id) ? indexFor(id) : undefined;
      const nextIndex = sentenceReviewKey(next) ? indexFor(next) : undefined;
      if (!quickRound && currentIndex !== undefined && nextIndex !== undefined &&
          study.sentences[currentIndex]?.group !== study.sentences[nextIndex]?.group) {
        toast("这一段复习完成，继续积累下一段！");
      }
      playItem(next);
    }
  };

  const gradeCard = (id: string, grade: Grade, moveOn = true) => {
    if (moveOn) updateStats((stats) => ({ ...stats, completed: { ...stats.completed,
      [planned.indexOf(id)]: { independent: grade !== Rating.Again, words: 1 },
    } }));
    setCompletedId(id);
    const at = Date.now();
    store.progress((progress) => {
      const ethanCards = { ...progress.ethanCards };
      for (const key of members.get(id) ?? []) {
        if (!Object.hasOwn(ethanCards, key)) continue;
        const previous = ethanCards[key];
        if (previous && previous.due > at) continue;
        ethanCards[key] = review(previous ?? undefined, grade, at, store.get().settings.retention);
      }
      return { ...progress, ethanCards };
    });
    setNow(at);
    if (moveOn) advance(id);
  };

  const remove = (id: string) => {
    const saved = store.get().progress.ethanCards;
    const keys = (members.get(id) ?? []).filter((key) => Object.hasOwn(saved, key));
    if (!keys.length) return;
    setRemoved({ id, entries: Object.fromEntries(keys.map((key) => [key, saved[key]])) });
    store.progress((progress) => {
      const ethanCards = { ...progress.ethanCards };
      for (const key of keys) delete ethanCards[key];
      return { ...progress, ethanCards };
    });
    if (sentenceReviewKey(id)) setSentenceState(id, "removed");
    advance(id);
  };

  const undoRemoval = () => {
    if (!removed) return;
    store.progress((progress) => ({
      ...progress, ethanCards: { ...removed.entries, ...progress.ethanCards },
    }));
    if (sentenceReviewKey(removed.id)) setSentenceState(removed.id, "active");
    setRemoved(undefined);
  };

  const startMixed = () => {
    onStart();
    const state = store.get();
    const { progress, settings } = state;
    if (!progress.session || progress.session.finished) {
      const now = Date.now();
      const eligible = mixed.filter((id) => !progress.cards[id] || progress.cards[id].due <= now);
      const ids = (eligible.length ? eligible : mixed).slice(0, 20);
      const session = buildMixedSession(atlas, progress, settings, contextSources, { ids });
      store.progress((current) => ({ ...current, session }));
    }
    go({ page: "learn" });
  };

  const startRound = (items: typeof due, quickMode = 0) => {
    setQuickRound(quickMode);
    const ordered = quickMode ? items : [...items].sort(([a], [b]) => {
      const ai = sentenceReviewKey(a) ? indexFor(a) : -1;
      const bi = sentenceReviewKey(b) ? indexFor(b) : -1;
      return (ai < 0 ? Infinity : ai) - (bi < 0 ? Infinity : bi);
    });
    items = ordered;
    resetStats();
    setSegmentBreak(undefined);
    setSummary(false);
    setEnded(false);
    setCompletedId(undefined);
    setPlanned(items.map(([id]) => id));
    setGame(undefined);
    setManaging(false);
    onStart();
    setRound(items.map(([id]) => id));
    setRevealedId(undefined);
    playItem(items[0]?.[0]);
  };

  return (
    <section className="panel scene-listening" aria-labelledby="ethan-review-title">
      <h2 id="ethan-review-title">{series} 本集生词复习</h2>
      {summary && <StudySummary group={segmentBreak && spellingIndex !== undefined ? study.sentences[spellingIndex].group + "已完成 · 本轮累计" : "本轮复习"} stats={ended ? totalStats : stats} cumulative={totalStats} cumulativeTotal={planned.length} total={ended || quickRound ? planned.length : planned.filter((key) => sentenceReviewKey(key) ? study.sentences.find((s, i) => sentenceIndex(s, i) === Number(key.split("-").at(-1)))?.group === statGroup : statGroup === "词语复习").length} reviewing ended={ended}
        closeLabel={ended ? "返回复习列表" : "继续复习"}
        onClose={() => {
          setSummary(false);
          if (segmentBreak && !ended) { const finished = segmentBreak; setSegmentBreak(undefined); advance(finished); }
          if (ended) { setRound(undefined); setRevealedId(undefined); }
        }} />}
      <div hidden={summary}>
      {card && id ? (
        <div className="ethan-review-card" key={id}>
          {quickRound > 0 && <p className="ngsl-count" role="status">
            第 {quickRound} 轮快速巩固 · {planned.indexOf(id) + 1}/{planned.length} · {completedId === id
              ? quick.retry.includes(id) ? "本轮需重练" : "本句已通过"
              : quick.retry.includes(id) ? "重点复习" : "待练句"}
          </p>}
          {spellingIndex !== undefined ? <EthanSentenceStudy key={id} {...study} active={!summary} review={{
            index: spellingIndex,
            remainingInGroup: (round ?? []).filter((key) => key !== completedId && sentenceReviewKey(key) && study.sentences[indexFor(key)]?.group === study.sentences[spellingIndex]?.group).length,
            started: playedId === id,
            onComplete: (clean, detail) => {
              updateStats((stats) => {
                const next = recordIssues(stats, planned.indexOf(id), detail.issues);
                return { ...next, completed: { ...next.completed,
                  [planned.indexOf(id)]: { independent: detail.independent, words: detail.words },
                } };
              });
              if (quickRound > 1 && quickRound === quickRoundNumber(study.episodeId) &&
                  !saveStudyValue(resultKey(id), quickResult(quickRound, clean))) {
                toast("本句巩固进度未保存，请检查浏览器存储空间。");
              }
              gradeCard(id, clean ? Rating.Good : Rating.Again, false);
              const nextId = round?.find((entry) => entry !== id && members.has(entry));
              if (!quickRound && nextId && (!sentenceReviewKey(nextId) || study.sentences[indexFor(nextId)]?.group !== study.sentences[spellingIndex]?.group)) {
                onStart(); setSegmentBreak(id); setSummary(true);
              }
              if (!round?.some((entry) => entry !== id && members.has(entry))) {
                onStart();
                setEnded(true);
                setSummary(true);
              }
            },
            onIssue: (slot, issue) => updateStats((stats) => recordIssues(stats, planned.indexOf(id), { [slot]: [issue] })),
            onReplay: () => updateStats((stats) => ({ ...stats, replays: stats.replays + 1 })),
            onNext: () => advance(id),
          }} /> : <>
          <p className="ethan-review-sentence" lang="en">{revealed ? card.sentence : card.prompt}</p>
          {card.meaning && <p lang="en">{card.meaning}</p>}
          {revealed && <div className="ethan-definition">
            {image && <img src={image} alt="" />}
            <strong lang="en">{card.text}</strong>
          </div>}
          <div className="scene-listening-actions">
            {revealed ? <>
              <button className="btn btn-ghost" type="button" onClick={() => gradeCard(id, Rating.Again)}>没想起来</button>
              <button className="btn btn-primary" type="button" onClick={() => gradeCard(id, Rating.Good)}>想起来了</button>
            </> : <button className="btn btn-ghost" type="button" onClick={() => setRevealedId(id)}>翻卡</button>}
          </div>
          </>}
          <div className="scene-listening-actions">
            <span className="ethan-study-timer">◷ {studyTime(stats.seconds)}</span>
            <button className="btn btn-ghost" type="button" onClick={() => { onStart(); setSummary(true); }}>查看成果</button>
            <button className="btn btn-ghost" type="button" onClick={() => remove(id)}>移出复习</button>
            <button className="btn btn-ghost" type="button" onClick={() => {
              onStart();
              setEnded(true);
              setSummary(true);
            }}>结束本轮</button>
          </div>
        </div>
      ) : (
        <>
          {quick.eligible.length > 0 && <div className="scene-listening-actions">
            <button className="btn btn-primary" type="button" onClick={() => {
              const restart = !quick.order.length;
              const number = restart ? roundNumber + 1 : roundNumber;
              if (restart && !saveStudyValue(roundKey(study.episodeId), number)) {
                toast("无法保存新轮次，请检查浏览器存储空间。");
                return;
              }
              startRound((restart ? quick.eligible : quick.order).map(key => [key, schedules.get(key) ?? null]), number);
            }}>
              {quick.order.length
                ? "第 " + roundNumber + " 轮快速巩固（剩余 " + quick.order.length + " 句）"
                : "开启新一轮巩固（" + quick.eligible.length + " 句）"}
            </button>
            <span className="ngsl-count">{quick.order.length
              ? <>先练 {quick.retry.length} 句重点句，再练 {quick.fresh.length} 句待练句。独立通过后本轮不再重复。</>
              : <>第 {roundNumber} 轮已完成。下一轮从头练习本集复习句，包含已掌握的句子，保留学习记录。</>}</span>
          </div>}
          <p className="ngsl-count" role="status">
            {available.length === 0 ? (allEntries.length ? "本集暂无待巩固条目，已掌握记录可在管理复习中查看。" : "可以把本集需要巩固的词语或句子加入复习。") :
              due.length ? `间隔复习 · 已加入 ${available.length} 项 · 到期 ${due.length} 项` :
                `已加入 ${available.length} 项 · 下次复习约 ${formatInterval(nextDue - now)}后`}
          </p>
          <div className="scene-listening-actions">
            {due.length > 0 && <button className="btn btn-ghost" type="button" onClick={() => startRound(due)}>
              间隔复习（{due.length}）
            </button>}
            {allEntries.length > 0 && <button className="btn btn-ghost" type="button"
              aria-expanded={managing} aria-controls="ethan-review-queue"
              onClick={() => setManaging((open) => !open)}>管理复习（{allEntries.length}）</button>}
            {spellingDue.length > 0 && <button className="btn btn-ghost" type="button" onClick={() => startRound(spellingDue)}>
              间隔复习 · 只练听写句（{spellingDue.length}）
            </button>}
            {showMixedReview && (!activeSession || activeSession.finished) && mixed.length > 0 && <button className="btn btn-ghost" type="button" onClick={startMixed}>
              {"课程条目转单词（" + mixed.length + "）"}
            </button>}
            {puzzleWords.length > 0 && <button className="btn btn-ghost" type="button"
              aria-pressed={game === "wordle"} onClick={() => { onStart(); setGame(game === "wordle" ? undefined : "wordle"); }}>猜词</button>}
            {puzzleWords.length > 1 && <button className="btn btn-ghost" type="button"
              aria-pressed={game === "crossword"} onClick={() => { onStart(); setGame(game === "crossword" ? undefined : "crossword"); }}>填字</button>}
          </div>
          {game && <EthanWordGame key={game + ":" + puzzleWords.map(({ answer }) => answer).join(",")}
            mode={game} words={puzzleWords} />}
          {allEntries.length > 0 && <><div className="review-list-toolbar" hidden={!managing}><label>句子状态 <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}><option value="active">待巩固</option><option value="retry">重点复习</option><option value="mastered">已掌握</option><option value="all">全部</option>
              <optgroup label="加入复习后的累计错次">
                {[1, 2, 3].map(n => <option key={n} value={"errors-" + n}>拼错 ≥ {n} 次</option>)}
              </optgroup>
            </select></label><span>{displayed.length} 项 <span className="review-list-hint">· 独立通过 3 个练习日后停止自动安排</span></span></div><p hidden={!managing} className="ngsl-count">最近 8 次整句拼写，右侧最新 · 绿点独立拼对，红点拼错或删改，黄点借助提示或多次重听</p><ul id="ethan-review-queue" className="ethan-review-queue" hidden={!managing}>
              {displayed.map(([id]) => {
                const item = cards.get(id)!;
                const state = sentenceReviewKey(id) ? sentenceState(id) : undefined;
                const history = state?.history;
                return <li key={id}>
                  <div className="review-row-body"><p className="review-row-sentence" lang="en">{sentenceReviewKey(id) ? item.sentence : item.text}</p>
                    <div className="review-row-meta"><span>{item.prompt}</span>{state && <span className={"review-state-badge" + (state.status === "mastered" ? " is-mastered" : "")}>
                      {quick.retry.includes(id) ? "重点复习" : state.status === "mastered" ? "已掌握" : quick.fresh.includes(id) ? "待巩固" : "快速已通过"}</span>}
                      {history && <span className="review-day-progress">
                        <span className="review-day-dots" role="img" aria-label={history.recent.map(x => outcomeLabels[x]).join("、")}>
                          {history.recent.map((x, i) => <i key={i} className={"is-" + x} title={outcomeLabels[x]} />)}
                        </span>
                        错 {history.mistakes} 次 · 连对 {history.streak} 次
                      </span>}
                      {state && <span title="不同练习日独立通过才累计，同一天不重复计数">{state.days.length}/3 个练习日</span>}
                    </div>
                  </div>
                  <div className="review-row-actions">
                    {sentenceReviewKey(id) && <button type="button" className="btn btn-ghost" onClick={() => startRound([[id, schedules.get(id) ?? null]])}><RotateCcw size={16} />重练</button>}
                    <button className="icon-btn review-remove" type="button" onClick={() => remove(id)} title="移出复习" aria-label={"移出复习 " + item.text}><X size={18} /></button>
                  </div>
                </li>;
              })}
          </ul></>}
        </>
      )}
      {removed && <div className="scene-listening-actions ethan-sentence-more">
        <span role="status">已移出 {cards.get(removed.id)?.text}</span>
        <button className="scene-word" type="button" onClick={undoRemoval}>撤销移出</button>
      </div>}
      </div>
    </section>
  );
}
