import { buildMixedSession } from "../../store/contextReview";
import { useSources } from "../../ui/WordSources";
import { setManualKnown } from "../../store/wordStatus";
import { Grid3x3, List } from "lucide-react";
import { useEffect, useState } from "react";
import type { WordRef } from "../../atlas/types";
import { useAtlas } from "../../atlas/context";
import { go } from "../../lib/router";
import { knownWordIds, wordStatus } from "../../store/wordStatus";
import { dueIds, newToday } from "../../store/session";
import { store, useStore, type Progress } from "../../store/store";
import { SceneListening } from "../scenes/SceneListening";
import { StudyWordRow } from "../vocabulary/StudyWordRow";
import { matchesPos } from "../vocabulary/wordSenses";
import { scenes } from "../scenes/scenes";
import index from "../../data/ngsl-index.json";
import "./ngsl.css";

const FILTERS = [
  ["all", "全部"], ["v.", "动词"], ["n.", "名词"], ["adj.", "形容词"],
  ["adv.", "副词"], ["other", "其他"],
] as const;
const PAGE_SIZE = 50;
const VIEW_KEY = "word-atlas:ngsl-view";
type StudyView = "list" | "grid";
const NEW_BATCH_SIZE = 10;

function dailyPlan(ids: string[], progress: Progress, dailyNew: number) {
  const known = knownWordIds(progress);
  const selected = new Set(ids.filter((id) => !known.has(id)));
  const newLeft = Math.max(0, dailyNew - newToday(progress));
  const due = dueIds(progress).filter((id) => selected.has(id)).slice(0, 120);
  const fresh = [...selected].filter((id) => !progress.cards[id]).slice(0, Math.min(newLeft, NEW_BATCH_SIZE));
  return { due, fresh, newLeft };
}

export function NgslPage({ byScene = false }: { byScene?: boolean }) {
  const atlas = useAtlas();
  const contextSources = useSources();
  const progress = useStore((state) => state.progress);
  const dailyNew = useStore((state) => state.settings.dailyNew);
  const [filter, setFilter] = useState<string>("all");
  const [view, setView] = useState<StudyView>(() => {
    if (byScene) return "list";
    try {
      return localStorage.getItem(VIEW_KEY) === "grid" ? "grid" : "list";
    } catch {
      return "list";
    }
  });
  const chooseView = (next: StudyView) => {
    setView(next);
    try { localStorage.setItem(VIEW_KEY, next); } catch { /* optional */ }
  };
  const [scene, setScene] = useState(() => {
    try {
      const saved = Number(sessionStorage.getItem("word-atlas:scene"));
      return Number.isInteger(saved) && scenes[saved] ? saved : 0;
    } catch {
      return 0;
    }
  });
  const chooseScene = (i: number) => {
    setScene(i);
    try { sessionStorage.setItem("word-atlas:scene", String(i)); } catch { /* optional */ }
  };
  const [hideKnown, setHideKnown] = useState(false);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [missingRanks, setMissingRanks] = useState<Set<number>>();
  const [onlyOutsideEthan, setOnlyOutsideEthan] = useState(false);
  useEffect(() => {
    if (byScene) return;
    const controller = new AbortController();
    void fetch(import.meta.env.BASE_URL + "local/ethan-ngsl-coverage.csv", { signal: controller.signal })
      .then((r) => r.ok ? r.text() : "")
      .then((csv) => {
        const gaps = new Set(Array.from(csv.matchAll(/^[^,\r\n]+,(\d+),\r?$/gm), (match) => Number(match[1])));
        if (gaps.size) setMissingRanks(gaps);
      }).catch(() => {});
    return () => controller.abort();
  }, [byScene]);

  const words: { word: WordRef; rank?: number; pos: string[] }[] = index.rows.flatMap(({ id, rank, pos }) => {
    const word = atlas.byId.get(id);
    return word ? [{ word, rank, pos }] : [];
  });
  const byWord = new Map(words.map((row) => [row.word.word.toLowerCase(), row]));
  const sceneWords = scenes[scene].words.flatMap((word) => {
    const row = byWord.get(word);
    if (row) return [row];
    const ref = atlas.words.find((item) => item.word.toLowerCase() === word);
    return ref ? [{ word: ref, pos: [] }] : [];
  });
  const filtered = byScene ? sceneWords : words.filter(({ pos, rank }) =>
    (!onlyOutsideEthan || (rank !== undefined && missingRanks?.has(rank))) &&
    (filter === "all" || pos.some((value) => matchesPos(value, filter))),
  );
  const known = knownWordIds(progress);
  const mastered = new Set(progress.ngslKnown);
  const knownCount = filtered.filter(({ word }) => known.has(word.id)).length;
  const visible = hideKnown ? filtered.filter(({ word }) => !known.has(word.id)) : filtered;
  const filteredIds = filtered.map(({ word }) => word.id);
  const { due, fresh, newLeft } = dailyPlan(filteredIds, progress, dailyNew);
  const extraCount = newLeft === 0
    ? Math.min(5, filteredIds.filter((id) => !known.has(id) && !progress.cards[id]).length)
    : 0;
  const active = progress.session && !progress.session.finished;

  const toggleKnown = (id: string) => {
    store.progress((current) => setManualKnown(current, [id], !current.ngslKnown.includes(id)));
  };

  const start = (newOnly: boolean, extra = false) => {
    const state = store.get();
    const unfinished = state.progress.session && !state.progress.session.finished;
    if (unfinished && !newOnly) {
      go({ page: "learn" });
      return;
    }
    const dailyLimit = extra ? newToday(state.progress) + 5 : state.settings.dailyNew;
    const plan = dailyPlan(filteredIds, state.progress, dailyLimit);
    const ids = newOnly ? plan.fresh : [...plan.due, ...plan.fresh];
    if (!ids.length) return;
    if (unfinished && !window.confirm("开始新词练习会结束当前未完成的轮次。已经答过的记录会保留。继续吗？")) return;
    const session = buildMixedSession(atlas, state.progress, state.settings, contextSources, { ids });
    store.progress((current) => ({ ...current, session }));
    go({ page: "learn" });
  };

  return (
    <div className="page ngsl-page">
      <header className="page-head">
        <h1 className="display">{byScene ? "按场景学习" : "NGSL 高频词"}</h1>
        {!byScene && <p className="lede">
          按 NGSL 1.2 频率排序 · {words.length.toLocaleString()} / {index.total.toLocaleString()} 个词已匹配词光
        </p>}
      </header>

      {byScene && (
        <div className="chips chips-scroll scene-picker" role="group" aria-label="词光场景列表">
          {scenes.map(({ name }, i) => (
            <button key={name} type="button" className={`chip-btn ${scene === i ? "is-on" : ""}`}
              aria-pressed={scene === i} onClick={() => chooseScene(i)}>{name}</button>
          ))}
        </div>
      )}
      {byScene && <SceneListening key={scene} sceneId={scenes[scene].id} lines={scenes[scene].lines}
        wordIds={new Map(sceneWords.map(({ word }) => [word.word.toLowerCase(), word.id]))} />}
      <div className="ngsl-controls">
        {!byScene && <div className="chips chips-scroll" role="group" aria-label="词性">
          {FILTERS.map(([value, label]) => (
            <button
              key={value}
              type="button"
              className={`chip-btn ${filter === value ? "is-on" : ""}`}
              aria-pressed={filter === value}
              onClick={() => { setFilter(value); setLimit(PAGE_SIZE); }}
            >
              {label}
            </button>
          ))}
        </div>}
        <button type="button" className="btn btn-primary" onClick={() => start(false)} disabled={!active && !due.length && !fresh.length}>
          {active ? "继续当前学习" : due.length || fresh.length ? "开始今日学习" : "当前分类今日已完成"}
        </button>
        {extraCount > 0 ? (
          <button type="button" className="btn btn-ghost" onClick={() => start(true, true)}>
            加学 {extraCount} 个新词
          </button>
        ) : (
          <button type="button" className="btn btn-ghost" onClick={() => start(true)} disabled={!fresh.length}>
            {fresh.length ? `只学新词（${fresh.length}）` : "只学新词"}
          </button>
        )}
      </div>

      <label className="ngsl-screening">
        <input type="checkbox" checked={hideKnown} onChange={(event) => setHideKnown(event.target.checked)} />
        隐藏已认识（{knownCount}）
      </label>
      {!byScene && missingRanks && <label className="ngsl-screening">
        <input type="checkbox" checked={onlyOutsideEthan}
          onChange={(event) => { setOnlyOutsideEthan(event.target.checked); setLimit(PAGE_SIZE); }} />
        只看 Ethan 未覆盖的 NGSL 词
      </label>}
      <p className="ngsl-count" aria-live="polite">
        {byScene ? scenes[scene].name : "当前分类"}共 {filtered.length.toLocaleString()} 个词 · 本轮复习 {due.length} 个 · 本轮新词 {fresh.length} 个 · 今日新词剩余 {newLeft} 个
      </p>
      {extraCount > 0 && <p className="ngsl-count">今日新词额度已用完，仍可加学一轮。</p>}
      <div className="ngsl-view-row">
        <p className="ngsl-count"># 后的数字是 NGSL 全表词频排名。</p>
        {!byScene && <div className="segmented segmented-icons" role="group" aria-label="词表视图">
          <button type="button" className={view === "grid" ? "is-on" : ""} aria-pressed={view === "grid"}
            aria-label="大图视图" title="大图视图" onClick={() => chooseView("grid")}>
            <Grid3x3 size={17} />
          </button>
          <button type="button" className={view === "list" ? "is-on" : ""} aria-pressed={view === "list"}
            aria-label="列表视图" title="列表视图" onClick={() => chooseView("list")}>
            <List size={17} />
          </button>
        </div>}
      </div>
      <ol className={view === "grid" ? "ngsl-words ngsl-tiles" : "ngsl-words"}>
        {visible.slice(0, limit).map(({ word, rank, pos }) => (
          <StudyWordRow key={word.id} word={word} rank={rank} pos={pos} large={view === "grid"}
            preferredPos={!byScene && filter !== "all" ? filter : undefined}
            known={mastered.has(word.id)} status={wordStatus(progress, word.id)}
            onToggleKnown={() => toggleKnown(word.id)} />
        ))}
      </ol>
      {limit < visible.length && (
        <button type="button" className="btn btn-ghost ngsl-more" onClick={() => setLimit(limit + PAGE_SIZE)}>
          显示更多
        </button>
      )}
      <p className="ngsl-source">
        <a href={index.source} target="_blank" rel="noreferrer">NGSL 1.2</a> ·{" "}
        <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">CC BY-SA 4.0</a>
      </p>
    </div>
  );
}
