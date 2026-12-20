import { mixContexts, questionsFor } from "../store/contextReview";
import { useSources } from "../ui/WordSources";
import { needsPractice } from "../store/wordRegistry";
import { activity } from "../lib/activity";
import { ArrowRight, ChevronLeft, ChevronRight, Flame, Keyboard, Sparkles } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { prefetch, useAtlas, useEntry } from "../atlas/context";
import { go, openWord } from "../lib/router";
import { ngslLitCount } from "../features/vocabulary/WordExtras";
import { cue } from "../lib/sound";
import { hashSeed } from "../lib/text";
import { learnedWordIds, masteredCount } from "../store/wordStatus";
import { buildSession, nextNew, todayPlan } from "../store/session";
import { isMastered } from "../store/srs";
import { dayKey, store, useStore } from "../store/store";
import { Galaxy } from "../galaxy/Galaxy";
import { Highlight, Pronounce } from "../ui/EntryView";
import { Illustration } from "../ui/Illustration";
import { Ring } from "../ui/Ring";

const BRAND = `${import.meta.env.BASE_URL}brand`;

function greeting(h: number) {
  if (h < 5) return "夜深了";
  if (h < 11) return "早上好";
  if (h < 14) return "中午好";
  if (h < 18) return "下午好";
  return "晚上好";
}

export function streakOf(days: Record<string, { r: number }>) {
  let n = 0;
  const d = new Date();
  if (!(days[dayKey(d)]?.r > 0)) d.setDate(d.getDate() - 1);
  while (days[dayKey(d)]?.r > 0) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}

export function Today() {
  const atlas = useAtlas();
  const progress = useStore((s) => s.progress);
  const settings = useStore((s) => s.settings);
  const [minute,refreshPlan]=useState(0);
  useEffect(()=>{const timer=window.setInterval(()=>refreshPlan(n=>n+1),30000);return ()=>window.clearInterval(timer)},[]);
  const plan = useMemo(() => todayPlan(atlas, progress, settings), [atlas, progress, settings,minute]);
  // Warm the first cards of today's journey so the session opens instantly.
  const firstIds = [...plan.due.slice(0, 4), ...plan.fresh.slice(0, 6)].filter(id=>atlas.byId.has(id)).join(",");
  useEffect(() => {
    const ids = firstIds.split(",").filter(Boolean);
    const t = window.setTimeout(() => void prefetch(atlas, ids), 800);
    return () => window.clearTimeout(t);
  }, [atlas, firstIds]);
  const now = new Date();
  const today = progress.days[dayKey()];
  const streak = streakOf(progress.days);
  const active = progress.session && !progress.session.finished ? progress.session : null;
  const total = plan.due.length + plan.fresh.length;
  const goal = settings.dailyNew + Math.min(plan.due.length, 60);
  const doneToday = today?.r ?? 0;
  const a=activity();
  const seconds=Math.floor(a.audio);
  const read=Object.values(a.pages).reduce((sum,n)=>sum+n,0);

  const nextOnly = plan.fresh.length ? plan.fresh : nextNew(atlas, progress, settings, 5);
  const newOnlyLabel = plan.fresh.length ? "只学新词" : `加学 ${nextOnly.length} 个新词`;

  const sources = useSources();
  const contexts = useMemo(() => questionsFor(atlas, progress, [...plan.due,...plan.fresh], sources),
    [atlas,progress,plan,sources]);
  const start = (opts?: { context?: boolean; reviewOnly?: boolean; newOnly?: boolean }) => {
    if (!active || opts?.newOnly) {
      const ids = opts?.context ? [...contexts.keys()] : opts?.newOnly ? nextOnly : undefined;
      if (ids && !ids.length) return;
      if (active && !window.confirm("开始新词练习会结束当前未完成的轮次。已经答过的记录会保留。继续吗？")) return;
      let s = buildSession(atlas, progress, settings, { reviewOnly: opts?.reviewOnly, ids });
      if (opts?.context) {
        s.contexts = Object.fromEntries(contexts);
        s.steps = s.steps.filter(step => step.kind !== "intro");
      } else {
        s = mixContexts(s,atlas,progress,sources,settings.spell);
      }
      if (!s.steps.length) return;
      store.progress((p) => ({ ...p, session: s }));
    }
    if (settings.sfx) void cue("start");
    go({ page: "learn" });
  };

  const week = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - i));
    const k = dayKey(d);
    return { k, label: "日一二三四五六"[d.getDay()], v: progress.days[k]?.r ?? 0, today: i === 6 };
  });

  const learned = learnedWordIds(progress).size;
  const mastered = masteredCount(progress);
  const teaser = (active ? active.newIds : plan.fresh).slice(0, 5).map((id) => atlas.byId.get(id)!).filter(Boolean);

  return (
    <div className="page today">
      <header className="greet">
        <p className="eyebrow">
          {now.getMonth() + 1}月{now.getDate()}日 · 星期{"日一二三四五六"[now.getDay()]}
        </p>
        <h1 className="display">{greeting(now.getHours())}，探索者。</h1>
      </header>

      <section className={`journey ${total === 0 && !active ? "is-clear" : ""}`}>
        <img className="journey-art" src={`${BRAND}/hero.webp`} alt="" fetchPriority="high" />
        <div className="journey-body">
          {active ? (
            <>
              <p className="eyebrow eyebrow-light">旅程进行中</p>
              <h2>
                还剩 <b>{active.steps.length - active.index}</b> 步
              </h2>
              <p className="journey-lede">进度已保存，随时接着走。</p>
            </>
          ) : total > 0 ? (
            <>
              <p className="eyebrow eyebrow-light">今日旅程</p>
              <h2>
                {plan.due.length > 0 && (
                  <>
                    复习 <b>{plan.due.length}</b>
                  </>
                )}
                {plan.due.length > 0 && plan.fresh.length > 0 && <i> · </i>}
                {plan.fresh.length > 0 && (
                  <>
                    新词 <b>{plan.fresh.length}</b>
                  </>
                )}
              </h2>
              <p className="journey-lede">约 {plan.minutes} 分钟。先温故，再知新。{[...plan.fresh,...plan.due].some(id=>progress.personal?.[id]) && "含个人词库 "+[...plan.fresh,...plan.due].filter(id=>progress.personal?.[id]).length+" 词。"}</p>
            </>
          ) : (
            <>
              <p className="eyebrow eyebrow-light">今日已完成</p>
              <h2>今天的星，都亮了。</h2>
              <p className="journey-lede">记忆需要一点留白。想多走一段，也可以。</p>
            </>
          )}
          {teaser.length > 0 && (
            <div className="teaser" aria-label="今天将遇见的新词">
              {teaser.map((w, i) => (
                <Illustration key={w.id} src={atlas.img(w, "thumb")} word={w.word} topic={w.topic} className={`teaser-${i}`} />
              ))}
              <span>今天会遇见它们</span>
            </div>
          )}
          <div className="journey-actions">
            {active || total > 0 ? (
              <button className="btn btn-primary btn-xl" onClick={() => start()}>
                {active ? "继续旅程" : "开始今天的旅程"} <ArrowRight size={20} />
              </button>
            ) : (
              <button className="btn btn-primary btn-xl" onClick={() => start({ newOnly: true })} disabled={!nextOnly.length}>
                {nextOnly.length ? newOnlyLabel : "暂无新词"} <Sparkles size={18} />
              </button>
            )}
            {!active && contexts.size > 0 && (
              <button className="btn btn-glass" title="用今日计划中的原句填空，计入今日进度" onClick={()=>start({context:true})}>
                原文语境复习（{contexts.size}）
              </button>
            )}
            {!active && plan.due.length > 0 && plan.fresh.length > 0 && (
              <button className="btn btn-glass" onClick={() => start({ reviewOnly: true })}>
                只复习
              </button>
            )}
            {(active || total > 0) && nextOnly.length > 0 && (
              <button className="btn btn-glass" onClick={() => start({ newOnly: true })}>{newOnlyLabel}</button>
            )}
            {!active && total === 0 && (
              <button className="btn btn-glass" onClick={() => go({ page: "practice" })}>
                <Keyboard size={18} /> 打字练习
              </button>
            )}
          </div>
          <div className="journey-actions journey-paths">
            <a className="btn btn-glass" href="#/ethan-lesson">按场景学习 <ArrowRight size={18} /></a>
            <a className="btn btn-glass" href="#/ngsl">NGSL 高频词 <ArrowRight size={18} /></a>
          </div>
        </div>
      </section>
      {!!progress.excludedClozeTerms?.length && (
        <details className="panel">
          <summary style={{cursor:"pointer"}}>语境填空已排除（{progress.excludedClozeTerms.length}）</summary>
          <div className="chips">
            {progress.excludedClozeTerms.map(term =>
              <button key={term} className="btn btn-ghost" onClick={() => store.progress(p => ({
                ...p, excludedClozeTerms: p.excludedClozeTerms?.filter(word => word !== term)
              }))}>恢复 {term}</button>)}
          </div>
        </details>
      )}
      <section className="panel activity-panel" aria-label="今日学习统计">
        <div><h3>正式学习</h3><b>{doneToday} 词次</b><small>新词 {today?.n??0} · 复习 {Math.max(0,doneToday-(today?.n??0))}</small></div>
        <div><h3>语言输入</h3><b>浏览 {read} 词</b><small>收听 {Math.floor(seconds/60)} 分 {seconds%60} 秒</small></div>
        <div><h3>主动输出</h3><b>听写 {a.spelled} 词</b><small>独立完成 {a.clean}/{a.sentences} 句 · 打字 {a.practice} 项</small></div>
        <details><summary>统计说明</summary>正式学习按首次评分计数。输入与输出从本机启用后记录。正文可见满两秒按段去重估算词数，收听按实际播放时间统计。听写与打字按完成次数统计，不额外改变复习计划。</details>
      </section>

      <a className="panel library-shortcut" href="#/personal">
        <strong>个人词库</strong>
        <span>已收录 {Object.keys(progress.personal ?? {}).length} · 待学习 {Object.keys(progress.personal ?? {}).filter(id=>needsPractice(progress,id)).length}</span>
        <ArrowRight size={18} />
      </a>
      <div className="today-grid">
        <WordOfDay />

        <section className="panel streak-panel">
          <div className="panel-head">
            <h3 className="eyebrow">这一周</h3>
            <span className={`streak ${streak ? "is-on" : ""}`}>
              <Flame size={16} /> 连续 {streak} 天
            </span>
          </div>
          <div className="streak-body">
            <Ring value={goal ? doneToday / goal : 0} size={112} stroke={8} tone="terra">
              <b>{doneToday}</b>
              <small>今日答题</small>
            </Ring>
            <ol className="week">
              {week.map((d) => (
                <li key={d.k} className={`${d.v ? "is-on" : ""} ${d.today ? "is-today" : ""}`} title={`${d.k}：${d.v} 题`}>
                  <span style={{ "--h": Math.min(1, d.v / 40) } as React.CSSProperties} />
                  <small>{d.label}</small>
                </li>
              ))}
            </ol>
          </div>
          <dl className="mini-stats">
            <div>
              <dt>已点亮</dt>
              <dd>{learned.toLocaleString()}</dd>
              <small>语境已会 {new Set(progress.contextKnown.filter(id => !progress.ngslKnown.includes(id) && !progress.cards[id])).size} 个 · NGSL {ngslLitCount(progress.cards).toLocaleString()} 个</small>
            </div>
            <div>
              <dt>已掌握</dt>
              <dd>{mastered.toLocaleString()}</dd>
            </div>
            <div>
              <dt>全部词汇</dt>
              <dd>{atlas.count.toLocaleString()}</dd>
            </div>
          </dl>
        </section>

        <LevelPath />
        <GalaxyPanel learned={learned} total={atlas.count} />
        <Topics />
      </div>
    </div>
  );
}

function GalaxyPanel({ learned, total }: { learned: number; total: number }) {
  const today = useStore((s) => s.progress.days[dayKey()]);
  const ids = useStore((s) => s.progress.cards);
  const todayIds = useMemo(() => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    return Object.entries(ids)
      .filter(([, c]) => c.seen >= start.getTime())
      .map(([id]) => id);
  }, [ids]);
  void today;
  return (
    <section className="galaxy-panel" onClick={() => go({ page: "atlas", view: "galaxy" })} role="link" tabIndex={0} onKeyDown={(e) => e.key === "Enter" && go({ page: "atlas", view: "galaxy" })}>
      <Galaxy mode="mini" highlight={todayIds} />
      <div className="galaxy-panel-copy">
        <p className="eyebrow eyebrow-light">你的词汇星图</p>
        <h3>
          已点亮 <b>{learned.toLocaleString()}</b> 颗星
        </h3>
        <p>{learned ? `还有 ${(total - learned).toLocaleString()} 颗在等你。金色是今天新点亮的。` : `${total.toLocaleString()} 个词是 ${total.toLocaleString()} 颗星。学会一个，就点亮一颗。`}</p>
        <span className="btn btn-glass">
          进入星图 <ArrowRight size={18} />
        </span>
      </div>
    </section>
  );
}

function WordOfDay() {
  const atlas = useAtlas();
  const pick = useMemo(() => {
    const pool = atlas.words.filter((w) => w.cefr >= 2 && w.media & 1);
    const list = pool.length ? pool : atlas.words;
    return list[hashSeed(dayKey()) % list.length];
  }, [atlas]);
  const { entry } = useEntry(pick?.id);
  if (!pick) return null;
  return (
    <section className="panel wotd" onClick={() => openWord(pick.id)} role="button" tabIndex={0} onKeyDown={(e) => e.key === "Enter" && openWord(pick.id)} aria-label={`今日一词：${pick.word}`}>
      <Illustration src={atlas.img(pick)} word={pick.word} topic={pick.topic} className="wotd-art" />
      <div className="wotd-body">
        <h3 className="eyebrow">今日一词</h3>
        <p className="wotd-word" lang="en">
          {pick.word}
        </p>
        {entry && (
          <div onClick={(e) => e.stopPropagation()}>
            <Pronounce entry={entry} refw={pick} />
          </div>
        )}
        <p className="wotd-zh">{pick.zh}</p>
        {entry?.ex[0] && (
          <p className="wotd-ex" lang="en">
            <Highlight text={entry.ex[0].en} word={entry.w} />
          </p>
        )}
      </div>
    </section>
  );
}

function LevelPath() {
  const atlas = useAtlas();
  const progress = useStore((s) => s.progress);
  const start = useStore((s) => s.settings.startLevel);
  const levels = useMemo(() => {
    const out = atlas.cefr.map((name) => ({ name, total: 0, seen: 0, mastered: 0 }));
    const learned = learnedWordIds(progress);
    const mastered = new Set(progress.ngslKnown);
    for (const w of atlas.words) {
      const l = out[w.cefr];
      l.total++;
      if (learned.has(w.id)) {
        l.seen++;
        if (mastered.has(w.id) || isMastered(progress.cards[w.id])) l.mastered++;
      }
    }
    return out;
  }, [atlas, progress]);
  const NAMES = ["入门", "基础", "进阶", "中高", "高级", "精通"];
  return (
    <section className="panel path-panel">
      <div className="panel-head">
        <h3 className="eyebrow">学习路线 · 从 A1 到 C2</h3>
        <span className="legend">
          <i className="lg-seen" /> 已学 <i className="lg-done" /> 已掌握
        </span>
      </div>
      <ol className="route">
        {levels.map((l, i) => {
          const seen = l.seen / Math.max(1, l.total);
          const done = l.mastered / Math.max(1, l.total);
          return (
            <li key={l.name} className={`${i === start ? "is-start" : ""} ${l.seen ? "is-on" : ""}`}>
              <button onClick={() => go({ page: "atlas", level: l.name })} aria-label={`${l.name} ${NAMES[i]}，已学 ${l.seen} / ${l.total}`}>
                <span className="station" style={{ "--seen": seen, "--done": done } as React.CSSProperties}>
                  <b>{l.name}</b>
                </span>
                <span className="station-name">{NAMES[i]}</span>
                <span className="station-count">
                  {l.seen}
                  <small>/{l.total}</small>
                </span>
                {i === start && <span className="station-flag">起点</span>}
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function Topics() {
  const atlas = useAtlas();
  const tiles = useRef<HTMLUListElement>(null);
  const [edges, setEdges] = useState({ start: true, end: true });
  const updateEdges = () => {
    const el = tiles.current;
    if (!el) return;
    // Desktop tiles have a 2px inset that scroll snapping may include. Bypass that inset at the left edge.
    const start = el.scrollLeft <= 3;
    const end = el.scrollLeft + el.clientWidth >= el.scrollWidth - 1;
    setEdges((previous) => previous.start === start && previous.end === end ? previous : { start, end });
  };
  useEffect(() => {
    const el = tiles.current;
    if (!el) return;
    const observer = new ResizeObserver(updateEdges);
    observer.observe(el);
    updateEdges();
    return () => observer.disconnect();
  }, [atlas.topics]);

  const move = (direction: -1 | 1) => {
    const el = tiles.current;
    if (!el) return;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollBy({
      left: direction * el.clientWidth * 0.75,
      behavior: reducedMotion ? "auto" : "smooth",
    });
  };
  const counts = useMemo(() => {
    const c = new Array(atlas.topics.length).fill(0);
    atlas.words.forEach((w) => c[w.topic]++);
    return c;
  }, [atlas]);
  return (
    <section className="topics-panel">
      <div className="panel-head">
        <h3 className="eyebrow">按雅思话题探索</h3>
        <div className="topic-actions">
          <button className="link" onClick={() => go({ page: "atlas" })}>打开图鉴</button>
          <button type="button" className="icon-btn" aria-label="向左浏览话题" aria-controls="today-topics"
            onClick={() => move(-1)} disabled={edges.start}>
            <ChevronLeft size={19} />
          </button>
          <button type="button" className="icon-btn" aria-label="向右浏览话题" aria-controls="today-topics"
            onClick={() => move(1)} disabled={edges.end}>
            <ChevronRight size={19} />
          </button>
        </div>
      </div>
      <ul id="today-topics" ref={tiles} className="topic-tiles" onScroll={updateEdges}>
        {atlas.topics.map(([key, name], i) => (
          <li key={key}>
            <button onClick={() => go({ page: "atlas", topic: key })}>
              <img src={`${BRAND}/topic-${key}.webp`} alt="" loading="lazy" onError={(e) => (e.currentTarget.style.visibility = "hidden")} />
              <span>
                <b>{name}</b>
                <small>{counts[i]} 个词</small>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
