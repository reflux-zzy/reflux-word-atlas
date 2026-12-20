import { WordCardExtras } from "../ui/WordCardExtras";
import { LocalDictionary } from "../features/dictionary/LocalDictionary";
import { openWord } from "../lib/router";
import { VocabularyWord } from "../ui/VocabularyWord";
import { setManualKnown } from "../store/wordStatus";
import { useSources } from "../ui/WordSources";
import { definition, enroll } from "../features/vocabulary/collectWords";
import { wordStatus } from "../store/wordStatus";

import { useState } from "react";
import { useAtlas } from "../atlas/context";
import { needsPractice, resolveWordId, wordIndex } from "../store/wordRegistry";
import { store, useStore } from "../store/store";
import { Speak } from "../ui/Speak";

export function PersonalLibrary() {
  const [grid, setGrid] = useState(() => localStorage.getItem("personal-view") === "grid");
  const [lookup, setLookup] = useState("");
  const atlas = useAtlas();
  function openCard(id:string, term:string) {
    if (atlas.byId.has(id)) openWord(id);
    else setLookup(term);
  }
  const progress = useStore((s) => s.progress);
  const personal = progress.personal;
  const accent = useStore((s) => s.settings.accent);
  const [notice, setNotice] = useState("");
  const groups = useSources();
  const candidates = [...groups].filter(
    ([id]) => !personal?.[id] && !progress.dailyWordQueue.includes(id) && !wordStatus(progress, id),
  );
  const [selected, select] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  async function load() {
    setLoading(true);
    const result: Record<string, string> = {};
    for (const [id, [item]] of candidates) {
      result[id] = item.wordId ? (atlas.byId.get(id)?.zh ?? "") : await definition(item.word);
    }
    select((old) => ({ ...result, ...old }));
    setLoading(false);
  }
  const [checked, check] = useState<string[]>([]);
  const entries = Object.entries(personal ?? {}).sort(([, a], [, b]) => (a.card?.due ?? 0) - (b.card?.due ?? 0));
  const due = entries.filter(([id]) => needsPractice(progress, id));
  const [review, setReview] = useState(false);
  const allChecked = candidates.length > 0 && candidates.every(([id]) => checked.includes(id));
  const missing = candidates.filter(([id,[item]]) => checked.includes(id) && !item.wordId && !selected[id]?.trim()).length;
  const pending = review && candidates.length > 0;
  return (
    <section className="panel personal-library">
      {lookup && <LocalDictionary auto key={lookup} word={lookup} onClose={()=>setLookup("")}/>}
      <div className="chips">
        <button className={`chip-btn ${!pending ? "is-on" : ""}`} aria-pressed={!pending} onClick={()=>setReview(false)}>我的词条 · {entries.length}</button>
        <button className={`chip-btn ${pending ? "is-on" : ""}`} aria-pressed={pending} disabled={!candidates.length} onClick={()=>setReview(true)}>课程生词待确认 · {candidates.length}</button>
        <div className="segmented" role="group" aria-label="个人词库视图" style={{marginLeft:"auto"}}>
          {[false,true].map(value=><button key={String(value)} className={grid===value?"is-on":""} aria-pressed={grid===value}
            onClick={()=>{setGrid(value);localStorage.setItem("personal-view",value?"grid":"list")}}>{value?"词卡":"列表"}</button>)}
        </div>
      </div>
      <small role="status">{notice}</small>
      {!pending && <>
      <p className="muted">待学习 {due.length} · 个人词与图鉴共用今日计划，正式作答记入每日进度。</p>
      <form
        className="chips"
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          const term = String(data.get("term")).trim();
          const meaning = String(data.get("meaning")).trim();
          if (!term || !meaning) return setNotice("请填写单词和释义。");
          const key = resolveWordId(wordIndex(atlas.words), term);
          if (atlas.byId.has(key)) return setNotice("图鉴已有这个词，请在图鉴中学习，避免重复建卡。");
          if (personal?.[key]) return setNotice("个人词库已有这个词。");
          store.progress((p) => ({ ...p, personal: { ...p.personal, [key]: { term, meaning } } }));
          event.currentTarget.reset();
          setNotice("已加入个人词库。");
        }}
      >
        <input
          className="vocabulary-search"
          name="term"
          aria-label="单词或短语"
          placeholder="单词或短语"
          required
          maxLength={160}
        />
        <input
          className="vocabulary-search"
          name="meaning"
          aria-label="中文释义"
          placeholder="中文释义"
          required
          maxLength={500}
        />
        <button className="btn btn-ghost">加入</button>
      </form>
      </>}
      {pending && (
        <>
          <div className="chips collect-tools">
          <p className="muted">{missing ? `已选词中有 ${missing} 个缺少释义，请填入词典释义或手动补充。` : "核对释义后勾选，只有选中的词会加入学习。"}</p>
          <button type="button" className="btn btn-ghost" onClick={() => check(allChecked ? [] : candidates.map(([id]) => id))}>
            {allChecked ? "取消全选" : "一键全选"}
          </button>
          <button className="btn btn-ghost" disabled={loading} onClick={load}>
            {loading ? "正在查词…" : "填入词典释义"}
          </button>
          <button
            className="btn btn-primary"
            disabled={
              loading ||
              !checked.length ||
              missing > 0
            }
            onClick={() => {
              store.progress((p) =>
                candidates.reduce(
                  (next, [id, [item]]) => (checked.includes(id) ? enroll(next, item, selected[id] ?? "") : next),
                  p,
                ),
              );
              check([]);
              setNotice("已加入学习，已有记忆记录保持不变。");
            }}
          >
            加入选中（{checked.length}）
          </button>
          </div>
          <div className={grid?"vocabulary-cards":""}>
          {candidates.map(([id, [item]]) => (
            <div className={(grid?"vocabulary-card":"collect-row candidate")+" candidate-choice"} key={id}>
              <label className="candidate-check">
                <input
                  type="checkbox" aria-label={"选择 "+item.word}
                  checked={checked.includes(id)}
                  onChange={(e) => check(e.target.checked ? [...checked, id] : checked.filter((key) => key !== id))}
                />
              </label>
              {grid && <VocabularyWord grid word={item.word} entry={atlas.byId.get(id)} meaning={atlas.byId.get(id)?.zh || selected[id] || "查看本地词典"} onOpen={()=>openCard(id,item.word)}/>}
              <div className="chips">
                {!grid && <button className="library-term" onClick={()=>openCard(id,item.word)}>{item.word}</button>} <small className="muted">{item.wordId ? "图鉴 · " : ""}
                {({ preview: "预习", peek: "提示", wrong: "拼错", lookup: "查词", revised: "删改", manual: "手动" } as Record<string, string>)[
                  item.reason
                ] ?? "历史"}</small>
              </div>
              {!grid && item.wordId && <small>{atlas.byId.get(item.wordId)?.zh}</small>}
              {!item.wordId && (
                <input
                  className="vocabulary-search"
                  aria-label={item.word + " 的释义"}
                  placeholder="填写释义"
                  value={selected[id] ?? ""}
                  onChange={(e) => select({ ...selected, [id]: e.target.value })}
                />
              )}
              <WordCardExtras mode="sources" id={id} />
            </div>
          ))}
          </div>
        </>
      )}
      {!pending && !!entries.length && (
        <div className={grid?"vocabulary-cards":""}>
          {entries.map(([key, entry]) => (
            <div className={grid?"vocabulary-card":"collect-row"} key={key}>
              {grid ? <VocabularyWord grid word={entry.term} meaning={entry.meaning} caption={wordStatus(progress,key) ?? (entry.paused?"已暂停":entry.card?"学习中":"待首次自测")} onOpen={()=>openCard(key,entry.term)}/> : <>
              <button className="library-term" onClick={()=>openCard(key,entry.term)}>{entry.term}</button> · {entry.meaning} · {wordStatus(progress,key) ?? (entry.card ? new Date(entry.card.due).toLocaleString() : "待首次自测")}
              <Speak text={entry.term} url={null} accent={accent} size="sm" /></>}
              <div className="chips">
              <button className="scene-word" onClick={()=>store.progress(p=>setManualKnown(p,[key],!p.ngslKnown.includes(key)))}>{progress.ngslKnown.includes(key)?"撤销认识":"认识"}</button>
              <button
                className="scene-word"
                onClick={() => {
                  const value = window.prompt("修改本词释义", entry.meaning)?.trim();
                  if (value)
                    store.progress((p) => ({
                      ...p,
                      personal: {
                        ...p.personal,
                        [key]: { ...p.personal![key], meaning: value.slice(0, 500), changed: Date.now() },
                      },
                    }));
                }}
              >
                修改释义
              </button>
              <button
                className="scene-word"
                onClick={() =>
                  store.progress((p) => ({
                    ...p,
                    personal: { ...p.personal, [key]: { ...p.personal![key], paused: !entry.paused, changed: Date.now() } },
                  }))
                }
              >
                {entry.paused ? "恢复学习" : "暂停学习"}
              </button>
              </div>
              <WordCardExtras mode="sources" id={key} />
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
