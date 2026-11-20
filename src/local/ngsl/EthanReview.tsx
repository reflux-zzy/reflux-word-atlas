import { useEffect, useState } from "react";
import { useAtlas } from "../../atlas/context";
import { go } from "../../lib/router";
import { buildSession, knownWordIds } from "../../store/session";
import { EthanWordGame } from "./EthanWordGame";
import { EthanSentenceStudy, type EthanStudyProps } from "./EthanSentenceStudy";
import { formatInterval, Rating, review, type Grade } from "../../store/srs";
import { store, useStore, type Progress } from "../../store/store";
import { sentenceReviewKey } from "./ethanSpelling";
import { sentenceIndex } from "../courses/identity";
import { recordIssues, StudySummary, studyTime, useStudyStats } from "./studyStats";
import { toast } from "../../ui/Toast";

export function EthanReview({ study, onRoundChange, series = "Ethan" }: {
  study: EthanStudyProps;
  series?: string;
  onRoundChange: (active: boolean) => void;
}) {
  const cards = study.reviewCards;
  const onStart = study.pause;
  const atlas = useAtlas();
  const saved = useStore((state) => state.progress.ethanCards);
  const progress = useStore((state) => state.progress);
  const activeSession = useStore((state) => state.progress.session);
  const [game, setGame] = useState<"wordle" | "crossword">();
  const [managing, setManaging] = useState(false);
  const [now, setNow] = useState(Date.now);
  const [round, setRound] = useState<string[]>();
  const [playedId, setPlayedId] = useState<string>();
  const [revealedId, setRevealedId] = useState<string>();
  const [removed, setRemoved] = useState<{ id: string; entries: Progress["ethanCards"] }>();
  const [summary, setSummary] = useState(false);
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
  const available = [...schedules];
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
  const { stats, update: updateStats, reset: resetStats } = useStudyStats("review", reviewing && !summary && completedId !== id);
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
      if (currentIndex !== undefined && nextIndex !== undefined &&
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
    advance(id);
  };

  const undoRemoval = () => {
    if (!removed) return;
    store.progress((progress) => ({
      ...progress, ethanCards: { ...removed.entries, ...progress.ethanCards },
    }));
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
      const session = buildSession(atlas, progress, settings, { ids });
      store.progress((current) => ({ ...current, session }));
    }
    go({ page: "learn" });
  };

  const startRound = (items: typeof due) => {
    resetStats();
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
      {summary && <StudySummary group="本轮复习" stats={stats} total={planned.length} reviewing ended={ended}
        closeLabel={ended ? "返回复习列表" : "继续复习"}
        onClose={() => {
          setSummary(false);
          if (ended) { setRound(undefined); setRevealedId(undefined); }
        }} />}
      <div hidden={summary}>
      {card && id ? (
        <div className="ethan-review-card" key={id}>
          {spellingIndex !== undefined ? <EthanSentenceStudy key={id} {...study} active={!summary} review={{
            index: spellingIndex,
            started: playedId === id,
            onComplete: (clean, detail) => {
              updateStats((stats) => {
                const next = recordIssues(stats, planned.indexOf(id), detail.issues);
                return { ...next, completed: { ...next.completed,
                  [planned.indexOf(id)]: { independent: detail.independent, words: detail.words },
                } };
              });
              gradeCard(id, clean ? Rating.Good : Rating.Again, false);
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
          <p className="ngsl-count" role="status">
            {available.length === 0 ? "可以把本集想记的词或词组加入复习。" :
              due.length ? `已加入 ${available.length} 项 · 待复习 ${due.length} 项` :
                `已加入 ${available.length} 项 · 下次复习约 ${formatInterval(nextDue - now)}后`}
          </p>
          <div className="scene-listening-actions">
            {due.length > 0 && <button className="btn btn-primary" type="button" onClick={() => startRound(due)}>
              开始复习（{due.length}）
            </button>}
            {available.length > 0 && <button className="btn btn-ghost" type="button"
              aria-expanded={managing} aria-controls="ethan-review-queue"
              onClick={() => setManaging((open) => !open)}>管理复习（{available.length}）</button>}
            {spellingDue.length > 0 && <button className="btn btn-ghost" type="button" onClick={() => startRound(spellingDue)}>
              只练听写句（{spellingDue.length}）
            </button>}
            {mixed.length > 0 && <button className="btn btn-ghost" type="button" onClick={startMixed}>
              {activeSession && !activeSession.finished ? "继续当前学习" : "词光混合复习（" + mixed.length + "）"}
            </button>}
            {puzzleWords.length > 0 && <button className="btn btn-ghost" type="button"
              aria-pressed={game === "wordle"} onClick={() => { onStart(); setGame(game === "wordle" ? undefined : "wordle"); }}>猜词</button>}
            {puzzleWords.length > 1 && <button className="btn btn-ghost" type="button"
              aria-pressed={game === "crossword"} onClick={() => { onStart(); setGame(game === "crossword" ? undefined : "crossword"); }}>填字</button>}
          </div>
          {game && <EthanWordGame key={game + ":" + puzzleWords.map(({ answer }) => answer).join(",")}
            mode={game} words={puzzleWords} />}
          {available.length > 0 && <ul id="ethan-review-queue" className="ethan-review-queue" hidden={!managing}>
              {available.map(([id]) => {
                const item = cards.get(id)!;
                return <li key={id}>
                  <div lang="en"><strong>{item.text}</strong><p>{item.prompt}</p></div>
                  <button className="btn btn-ghost" type="button" onClick={() => remove(id)}
                    aria-label={"移出复习 " + item.text}>移出复习</button>
                </li>;
              })}
          </ul>}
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
