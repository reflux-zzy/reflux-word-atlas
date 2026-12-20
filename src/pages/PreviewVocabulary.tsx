import { PreviewKnown } from "../ui/PreviewKnown";
import { quickReading } from "../features/reading/quickReading";
import { definition } from "../features/vocabulary/collectWords";
import { LocalDictionary } from "../features/dictionary/LocalDictionary";
import { sentences } from "../ui/SentenceText";
import { PreviewModes } from "../ui/PreviewModes";
import { previewStatus, needsPractice, personalId, resolveWordId } from "../store/wordRegistry";
import { ChevronRight, Grid3x3, List } from "lucide-react";
import { useMemo, useState } from "react";
import { useAtlas } from "../atlas/context";
import { go } from "../lib/router";
import { previewOccurrenceClip, termKey, type PreviewWord, type ReadingPreview } from "../features/reading/readingPreview";
import { store, useStore, type Step } from "../store/store";
import { buildSession } from "../store/session";
import { VocabularyWord } from "../ui/VocabularyWord";
import { enterReading, reconcile } from "../store/readingSessions";
export function PreviewVocabulary({
  chapter,
  index,
  start,
}: {
  chapter: ReadingPreview;
  index: ReadonlyMap<string, ReturnType<typeof useAtlas>["words"][number]>;
  start: (words: PreviewWord[], position: number) => void;
}) {
  const atlas = useAtlas();
  const progress = useStore((state) => state.progress);
  const paused = reconcile(progress.pausedReading?.["unit:" + chapter.id], progress);
  const eligible = (word: PreviewWord) => needsPractice(progress, resolveWordId(index, word.term));
  const [cards, setCards] = useState(true);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("occurrence");
  const [checked,setChecked]=useState(new Map<string,PreviewWord>());
  const [showAll,setShowAll]=useState(false);
  const [deep,setDeep]=useState(true);
  const [limit,setLimit]=useState(40);
  const [lookup,setLookup]=useState("");
  const [pending,setPending]=useState("");
  const [notice,setNotice]=useState("");
  const keyOf=(word:PreviewWord)=>resolveWordId(index,word.term);
  const quick=useMemo(()=>deep ? [] : quickReading(chapter.paragraphs ?? [],index,sentences),[chapter,index,deep]);
  const known=(word:PreviewWord)=>{
    const id=keyOf(word);
    return progress.ngslKnown.includes(id) || progress.contextKnown.includes(id);
  };
  const words=deep ? chapter.words.filter(word=>showAll || !known(word)) : quick.filter(word=>showAll || !previewStatus(progress,keyOf(word))).map(word=>{
    const id=keyOf(word);
    return {...word,meaning:word.meaning || progress.personal?.[id]?.meaning || checked.get(id)?.meaning || ""};
  });
  const filtered = words.filter(
    (word) => termKey(word.term).includes(termKey(query)) || word.meaning.includes(query.trim()),
  );
  if (sort === "alphabet") filtered.sort((a, b) => a.term.localeCompare(b.term, "en"));
  const visible=deep ? filtered : filtered.slice(0,limit);
  const selected=[...checked.values()].filter(word=>!known(word));
  async function toggle(word:PreviewWord) {
    const id=keyOf(word);
    setNotice("");
    if(checked.has(id)) {
      setChecked(old=>{const next=new Map(old); next.delete(id); return next});
      return;
    }
    let meaning=word.meaning;
    if(!meaning) {
      setPending(id);
      meaning=await definition(word.term);
      setPending("");
      if(!meaning) {
        setNotice("本地词典未找到 "+word.term+" 的释义，请在个人词库补充后再选。");
        return;
      }
    }
    setChecked(old=>new Map(old).set(id,{...word,meaning}));
  }
  const startReview = (words: PreviewWord[]) => {
    if (paused && !window.confirm("重新开始将替换本章未完成的练习，日常进度不受影响。继续吗？")) return;
    const ids: string[] = [];
    const readingSources = { ...progress.readingSources };
    const personal = { ...progress.personal };
    const cards: Extract<Step, { kind: "reading-card" }>[] = [];
    for (const word of words) {
      const sourceId=resolveWordId(index,word.term);
      if(word.occurrence) readingSources["source:"+JSON.stringify([sourceId,chapter.id,word.occurrence.sentence])] = {id:sourceId,unit:chapter.id,sentence:word.occurrence.sentence,audio:previewOccurrenceClip(chapter.audio,chapter.paragraphs,word.occurrence)};
      if(!eligible(word)) continue;
      const ref = atlas.byId.get(resolveWordId(index,word.term));
      if (ref) ids.push(ref.id);
      else {
        const id = personalId(word.term);
        personal[id] ??= { term: word.term, meaning: word.meaning, sentence: word.occurrence?.sentence };
        // Keep only the fields needed for offline chapter recall. Other chapters
        // may use a different sense of the same personal term.
        const { term, meaning, hint, ipa, occurrence } = word;
        ids.push(id);
        cards.push({
          assess:true,
          id,
          kind: "reading-card",
          word: { term, meaning, hint, ipa, occurrence },
          audio: previewOccurrenceClip(chapter.audio, chapter.paragraphs, word.occurrence),
        });
      }
    }
    if (!ids.length && !cards.length) return;
    const { settings } = store.get();
    const session = buildSession(atlas, {...progress,personal}, settings, { ids: [...new Set(ids)] });
    store.progress((state) =>
      enterReading({ ...state, personal, readingSources }, { ...session, readingUnit: chapter.id, steps: session.steps.map(step=>cards.find(card=>card.id===step.id) ?? step) }),
    );
    go({ page: "learn" });
  };
  return (
    <section className="course-vocabulary">
      {!!chapter.paragraphs?.length && <PreviewModes deep={deep} disabled={!!pending} change={value=>{
        setDeep(value);setQuery("");setLimit(40);setNotice("");setCards(value);
      }}/>}
      <h2>本章词汇 · {filtered.length}</h2>
      <label className="ngsl-count"><input type="checkbox" checked={showAll} onChange={e=>setShowAll(e.target.checked)}/> {deep?"显示已认识的词":"显示已学和已收录词"}</label>
      {!deep && <p className="ngsl-count">勾选不熟悉的词。图鉴外的词在勾选时查询本地词典，切换视图保留已选词。</p>}
      {pending && <p role="status">正在查本地词典…</p>}
      {notice && <p role="status">{notice}</p>}
      <div className="vocabulary-toolbar">
        <input
          className="vocabulary-search"
          aria-label="搜索本章词汇"
          placeholder="搜索单词或释义"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <select aria-label="词汇排序" value={sort} onChange={(event) => setSort(event.target.value)}>
          <option value="occurrence">本章出现顺序</option>
          <option value="alphabet">字母顺序</option>
        </select>
        <div className="segmented segmented-icons" role="group" aria-label="词汇视图">
          <button
            type="button"
            className={cards ? "is-on" : ""}
            aria-pressed={cards}
            aria-label="大卡视图"
            title="大卡视图"
            onClick={() => setCards(true)}
          >
            <Grid3x3 size={17} />
          </button>
          <button
            type="button"
            className={!cards ? "is-on" : ""}
            aria-pressed={!cards}
            aria-label="列表视图"
            title="列表视图"
            onClick={() => setCards(false)}
          >
            <List size={17} />
          </button>
        </div>
      </div>
      <div className="vocabulary-review-actions">
        {deep && <button type="button" className="btn btn-primary" disabled={!visible.some(eligible)} onClick={() => startReview(visible)}>
          复习当前范围（{visible.filter(eligible).length}）
        </button>}
        <button type="button" className="btn btn-ghost" disabled={!!pending || !selected.some(eligible)} onClick={() => startReview(selected)}>
          复习选中（{selected.filter(eligible).length}/{selected.length}）
        </button>
        {deep && <button
          type="button"
          className="scene-word"
          disabled={!visible.length}
          onClick={() => setChecked((old) => new Map([...old, ...visible.filter(word=>!known(word)).map(word=>[keyOf(word),word] as const)]))}
        >
          全选当前范围
        </button>}
        <button type="button" className="scene-word" disabled={!!pending || !checked.size} onClick={() => setChecked(new Map())}>
          清空选择
        </button>
      </div>
      <p className="ngsl-count">跳过已会和未到期的词。图鉴外的词与短语在开始后加入个人词库，与今日学习共用复习计划。</p>
      {paused && (
        <button
          className="btn btn-primary"
          onClick={() => {
            store.progress((p) => enterReading(p, paused));
            go({ page: "learn" });
          }}
        >
          继续本章（还剩 {paused.steps.length - paused.index} 步）
        </button>
      )}
      {!visible.length && <p className="ngsl-count">当前范围没有匹配的词。</p>}
      <ul className={cards ? "vocabulary-cards" : "vocabulary-rows"}>
        {visible.map((word, position) => {
          const ref = atlas.byId.get(resolveWordId(index,word.term));
          return (
            <li key={word.term} className={cards ? "vocabulary-card" : "vocabulary-row"}>
              <input
                className="vocabulary-select"
                type="checkbox"
                aria-label={"选择 " + word.term}
                checked={!known(word) && checked.has(keyOf(word))}
                disabled={!!pending || known(word)}
                onChange={()=>void toggle(word)}
              />
              <VocabularyWord
                word={word.term}
                entry={ref}
                grid={cards}
                ipa={word.ipa}
                meaning={word.meaning || "本地词典"}
                onOpen={() => word.meaning ? start(visible, position) : setLookup(word.term)}
              >
                <PreviewKnown progress={progress} id={keyOf(word)} term={word.term} disabled={!!pending}
                  onMark={()=>setChecked(old=>{
                    const next=new Map(old);
                    next.delete(keyOf(word));
                    return next;
                  })}/>
                {cards && (
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={"查看 " + word.term + " 详情"}
                    title="词卡详情"
                    onClick={() => word.meaning ? start(visible, position) : setLookup(word.term)}
                  >
                    <ChevronRight size={17} />
                  </button>
                )}
              </VocabularyWord>
            </li>
          );
        })}
      </ul>
      {!deep && filtered.length>limit && <button className="chip-btn" onClick={()=>setLimit(n=>n+40)}>再显示 40 个词</button>}
      {lookup && <LocalDictionary auto key={lookup} word={lookup} onClose={()=>setLookup("")}/>}
    </section>
  );
}
