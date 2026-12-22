import { definition, enroll } from "./collectWords";
import { courseUnit, enterReading, reconcile } from "../../store/readingSessions";
import { buildMixedSession } from "../../store/contextReview";
import { useSources } from "../../ui/WordSources";
import { wordIndex, resolveWordId, needsPractice, canSelectForPractice } from "../../store/wordRegistry";
import { vocabularyMetrics, type VocabularyText } from "./vocabularyOrder";
import { useEffect, useRef, useState } from "react";
import { Grid3x3, List, MoreHorizontal, Volume2 } from "lucide-react";
import { useAtlas } from "../../atlas/context";
import { useStore, store } from "../../store/store";
import { setManualKnown, setWordStatus, wordStatus } from "../../store/wordStatus";
import { go, openWord } from "../../lib/router";
import { LocalDictionary } from "../dictionary/LocalDictionary";
import { VocabularyWord } from "../../ui/VocabularyWord";
import { rememberVocabulary, vocabularyItems, type VocabularyItem } from "./vocabulary";
const labels: Record<string,string> = { peek: "偷瞄", lookup: "查词", wrong: "拼错", revised: "多次删改", manual: "主动加入", preview: "预习生词", history: "历史学习记录" };
export function CourseVocabulary({ library, course, play, segments, courses, onOpenCourse, textUnits = [], wordmap = {} }: { library?: string; course: string; courses?: { id: string; title: string; lessonUrl?: string }[]; textUnits?: VocabularyText[]; wordmap?: Readonly<Record<string,string>>; onOpenCourse?: (id: string) => void; segments: { label: string; indexes: number[] }[]; play: (item: { start: number; end: number; en: string }) => Promise<void> }) {
  const atlas = useAtlas();
  const contextSources = useSources();
  const progress = useStore((s) => s.progress);
  const [sort, setSort] = useState("alphabet");
  const [loaded, setLoaded] = useState<VocabularyText[]>([]);
  const [readCount, setReadCount] = useState(0);
  const courseSignature = JSON.stringify(courses ?? []);
  useEffect(() => {
    if (!courses) return;
    const controller = new AbortController();
    setLoaded([]); setReadCount(0);
    void Promise.all(courses.map(async (c) => {
      try {
        if (!c.lessonUrl) return [];
        const response = await fetch(c.lessonUrl, { signal: controller.signal });
        if (!response.ok) return [];
        const lesson = await response.json();
        const lines = Array.isArray(lesson.lines) ? lesson.lines : [];
        if (!controller.signal.aborted) setReadCount((n) => n + 1);
        return lines.filter((line: { en?: unknown; start?: unknown }) => typeof line.en === "string" && typeof line.start === "number")
          .map((line: { en: string; start: number }) => ({ course: c.id, text: line.en, start: line.start }));
      } catch { return []; }
    })).then((parts) => { if (!controller.signal.aborted) setLoaded(parts.flat()); });
    return () => controller.abort();
  }, [courseSignature]);
  const [view, setView] = useState<"grid" | "list">("grid");
  const [selection, setSelection] = useState<Set<string>>(new Set());
  const [scope, setScope] = useState("all");
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("learning");
  const [expanded, setExpanded] = useState<string>();
  const [dictionary, setDictionary] = useState<string>();
  const grouped = new Map<string,VocabularyItem[]>();
  for (const item of vocabularyItems(progress.studyRecords)) {
    if ((courses ? !courses.some((c) => c.id === item.course) : item.course !== course) || scope !== "all" && !segments[Number(scope)]?.indexes.includes(item.index)) continue;
    grouped.set(item.word.toLowerCase(), [...(grouped.get(item.word.toLowerCase()) ?? []), item]);
  }
  const identity=(source:VocabularyItem)=>source.wordId && atlas.byId.has(source.wordId) ? source.wordId : resolveWordId(wordIndex(atlas.words),source.word);
  const entries = [...grouped].filter(([word, sources]) => {
    const status = wordStatus(progress, identity(sources[0]));
    return word.includes(query.toLowerCase()) && (filter === "all" || status !== "已掌握" && status !== "语境已会");
  });
  const metrics = vocabularyMetrics(courses ? loaded : textUnits, entries.map(([word]) => word), wordmap);
  const courseOrder = new Map(courses?.map((c, i) => [c.id, i]) ?? [[course, 0]]);
  const fallback = (sources: VocabularyItem[]) => Math.min(...sources.map((s) => (courseOrder.get(s.course) ?? 0) * 1e8 + s.start));
  entries.sort(([a, sa], [b, sb]) => {
    const ma = metrics.get(a)!, mb = metrics.get(b)!;
    if (sort === "frequency" && ma.count !== mb.count) return mb.count - ma.count;
    if (sort !== "alphabet") {
      if (Number.isFinite(ma.first) && Number.isFinite(mb.first) && ma.first !== mb.first) return ma.first - mb.first;
      if (fallback(sa) !== fallback(sb)) return fallback(sa) - fallback(sb);
    }
    return a.localeCompare(b, "en");
  });
  const eligible = entries.filter(([, sources]) => {
    const id=identity(sources[0]);
    return (atlas.byId.has(id)||progress.personal?.[id]) && needsPractice(progress,id);
  });
  const selectable = entries.filter(([, sources]) => canSelectForPractice(progress, identity(sources[0])));
  const selected = selectable.filter(([word]) => selection.has(word));
  const unit = courseUnit(library, course);
  const paused = reconcile(progress.pausedReading?.["unit:" + unit], progress);
  const [busy, setBusy] = useState(false);
  const request = useRef(0);
  useEffect(() => () => { request.current++; }, [unit]);
  const startReview = async (onlySelected: boolean) => {
    if (busy) return;
    const chosen = onlySelected ? selected : eligible;
    if (!chosen.length) return;
    if (paused && !window.confirm("重新开始将替换这个生词本未完成的复习，日常练习不受影响。继续吗？")) return;
    const token = ++request.current;
    const missing = chosen.filter(([, sources]) => {
      const id = identity(sources[0]);
      return !atlas.byId.has(id) && !progress.personal?.[id];
    });
    setNotice("");
    setBusy(true);
    try {
      const meanings = new Map<string, string>();
      for (let i = 0; i < missing.length; i += 4) {
        await Promise.all(missing.slice(i, i + 4).map(async ([word]) => {
          meanings.set(word, await definition(word));
        }));
        if (request.current !== token) return;
      }
      const current = store.get();
      if (current.progress.datasetId !== progress.datasetId || current.progress.session !== progress.session) {
        setNotice("学习进度有更新，请重新开始复习。");
        return;
      }
      let next = current.progress;
      for (const [word, [source]] of missing) {
        next = enroll(next, { ...source, wordId: undefined }, meanings.get(word) ?? "");
      }
      const ids = [...new Set(chosen.map(([, sources]) => identity(sources[0])))].filter(id =>
        (atlas.byId.has(id) || next.personal?.[id]) && (onlySelected ? canSelectForPractice(next, id) : needsPractice(next, id)));
      const failed = missing.filter(([, [source]]) => !next.personal?.[identity(source)]).map(([word]) => word);
      if (failed.length) {
        setNotice("本地词典未找到释义：" + failed.join("、") + "。请在个人词库补充释义，或取消勾选后重试。");
        return;
      }
      if (!ids.length) { setNotice("当前没有可复习的词。"); return; }
      const session = buildMixedSession(atlas, next, current.settings, contextSources, { ids });
      store.progress(() => enterReading(next, { ...session, readingUnit: unit }));
      go({ page: "learn" });
    } finally {
      if (request.current === token) setBusy(false);
    }
  };
  return <section className="course-vocabulary"><h2>{courses ? "课程生词本" : "本集生词本"} · {entries.length}</h2>
    <div className="vocabulary-toolbar">
      <input className="vocabulary-search" aria-label="搜索生词" placeholder="搜索生词" value={query} onChange={(e) => setQuery(e.target.value)} />
      <select aria-label="课程段落" value={scope} onChange={(e) => { setScope(e.target.value); setSelection(new Set()); }}><option value="all">{courses ? "课程全部章节" : "本集全部"}</option>{segments.map((segment, i) => <option key={i} value={i}>{segment.label}</option>)}</select>
      <select aria-label="生词范围" value={filter} onChange={(e) => setFilter(e.target.value)}><option value="learning">待学习</option><option value="all">全部记录</option></select>
      <select aria-label="生词排序" value={sort} onChange={(e) => setSort(e.target.value)}><option value="alphabet">字母顺序</option><option value="occurrence">课程出现顺序</option><option value="frequency">出现频率（高到低）</option></select>
      <div className="segmented segmented-icons" role="group" aria-label="生词本视图">
        <button type="button" className={view === "grid" ? "is-on" : ""} aria-label="大图视图" title="大图视图" aria-pressed={view === "grid"} onClick={() => setView("grid")}><Grid3x3 size={17} /></button>
        <button type="button" className={view === "list" ? "is-on" : ""} aria-label="列表视图" title="列表视图" aria-pressed={view === "list"} onClick={() => setView("list")}><List size={17} /></button>
      </div>
    </div>
    <p className="ngsl-count">按单词去重 · {grouped.size} 个记录 · 已掌握、语境已会可在「全部记录」查看 <span title="偷瞄、确认拼错、多次删改和主动加入会收录。旧课程单词复习及本集出现的历史学习中单词会补入；无法追溯的旧查词不会凭空补造。">ⓘ</span></p>
    {sort === "frequency" && <p className="ngsl-count">按字幕中的出现次数统计，包含常见词形，不是生词加入次数。{courses && `已读取 ${readCount}/${courses.length} 章；未读取完时统计不完整。`}</p>}
    <div className="vocabulary-review-actions">
      {paused && <button type="button" className="btn btn-primary" disabled={busy} onClick={() => {
        store.progress(p => enterReading(p, paused));
        go({ page: "learn" });
      }}>继续生词本复习（{paused.index + 1}/{paused.steps.length}）</button>}
      <button type="button" className="btn btn-primary" disabled={busy || !eligible.length} onClick={() => startReview(false)}>复习当前范围（{eligible.length}）</button>
      <button type="button" className="btn btn-ghost" disabled={busy || !selected.length} onClick={() => startReview(true)}>复习选中（{selected.length}）</button>
      <button type="button" className="scene-word" onClick={() => setSelection(new Set(selectable.map(([word]) => word)))}>全选可复习词（{selectable.length}）</button>
      <button type="button" className="scene-word" onClick={() => setSelection(new Set())}>清空选择</button>
    </div>
    <p className="ngsl-count">「复习当前范围」只包含已收录的新词和到期词。手动勾选可提前练习未到期的词，不改变复习时间。勾选「词典生词」并点击「复习选中」，将自动查找释义并收录到个人词库。生词本不会因本次通过而自动移除。</p>
    {progress.session && !progress.session.finished && <p className="ngsl-count">日常练习已保留，退出本轮后可从首页继续。</p>}
    {busy && <p role="status">正在查找本地释义…</p>}
    {notice && <p role="status">{notice}</p>}
    {!entries.length && <p className="ngsl-count">当前范围没有生词。</p>}
    <ul className={view === "grid" ? "vocabulary-cards" : "vocabulary-rows"}>
      {entries.map(([word, sources]) => { const first = sources[0]; const id=identity(first); const ref=atlas.byId.get(id); const personal=progress.personal?.[id]; const available=selectable.some(([key])=>key===word);
        const status = wordStatus(progress, id) ?? (personal ? personal.paused?"已暂停":personal.card?"学习中":"个人新词":null);
        const open = () => ref ? openWord(ref.id) : setDictionary(word);
        return <li className={view === "grid" ? "vocabulary-card" : "vocabulary-row"} key={word}>
          <input className="vocabulary-select" type="checkbox" aria-label={"选择 " + word} checked={available && selection.has(word)} disabled={busy || !available} title={!available ? "已认识或已暂停" : "选择加入本轮复习"} onChange={(e) => setSelection((old) => { const next = new Set(old); if (e.target.checked) next.add(word); else next.delete(word); return next; })} />
          <VocabularyWord word={word} entry={ref} grid={view === "grid"} onOpen={open}
            meaning={ref?.zh ?? personal?.meaning ?? "本地词典查看释义"}
            caption={<>{status ?? (ref ? "未学" : "词典生词")}{sort === "frequency" && ` · 出现 ${metrics.get(word)?.count ?? 0} 次`}</>}>
            <button type="button" className="btn btn-ghost" onClick={() => store.progress(p => setManualKnown(p, [id], !p.ngslKnown.includes(id)))}>
              {progress.ngslKnown.includes(id) ? "撤销认识" : "认识"}
            </button>
            <button type="button" className="icon-btn" aria-label={`查看 ${word} 的来源与操作`} title="来源与操作" aria-expanded={expanded === word} onClick={() => setExpanded(expanded === word ? undefined : word)}><MoreHorizontal size={18} /></button>
          </VocabularyWord>
          {expanded === word && <div className="vocabulary-detail">
            <div className="vocabulary-detail-actions"><LocalDictionary word={word} />{ref && status !== "学习中" && <button className="scene-word" onClick={() => store.progress((p) => setWordStatus(p, ref.id, "学习中"))}>设为学习中</button>}
              <button className="scene-word" onClick={() => sources.forEach((s) => rememberVocabulary({ ...s, removed: true }))}>移出生词本</button></div>
            {sources.map((source) => <div className="vocabulary-source" key={source.course + ":" + source.index}><p>{source.sentence}</p><small>{courses?.find((c) => c.id === source.course)?.title}{courses ? " · " : ""}{labels[source.reason] ?? source.reason} · 第 {source.index + 1} 句</small><button type="button" className="icon-btn" aria-label={onOpenCourse ? "打开来源章节：" + (courses?.find((c) => c.id === source.course)?.title ?? source.course) : `重听第 ${source.index + 1} 句`} title={onOpenCourse ? "打开来源章节" : "重听原句"} onClick={() => onOpenCourse ? onOpenCourse(source.course) : void play({ ...source, en: source.sentence })}><Volume2 size={16} /></button></div>)}
          </div>}
        </li>;
      })}
    </ul>
    {dictionary && <LocalDictionary key={dictionary} word={dictionary} auto onClose={() => setDictionary(undefined)} />}
  </section>;
}
