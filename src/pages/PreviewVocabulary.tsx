import { needsPractice, personalId, resolveWordId } from "../store/wordRegistry";
import { ChevronRight, Grid3x3, List } from "lucide-react";
import { useState } from "react";
import { useAtlas } from "../atlas/context";
import { go } from "../lib/router";
import { previewOccurrenceClip, termKey, type PreviewWord, type ReadingPreview } from "../local/readingPreview";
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
  const [checked, setChecked] = useState(new Set<string>());
  const visible = chapter.words.filter(
    (word) => termKey(word.term).includes(termKey(query)) || word.meaning.includes(query.trim()),
  );
  if (sort === "alphabet") visible.sort((a, b) => a.term.localeCompare(b.term, "en"));
  const selected = chapter.words.filter((word) => checked.has(word.term));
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
      <h2>本章词汇 · {visible.length}</h2>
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
        <button type="button" className="btn btn-primary" disabled={!visible.some(eligible)} onClick={() => startReview(visible)}>
          复习当前范围（{visible.filter(eligible).length}）
        </button>
        <button type="button" className="btn btn-ghost" disabled={!selected.some(eligible)} onClick={() => startReview(selected)}>
          复习选中（{selected.filter(eligible).length}/{selected.length}）
        </button>
        <button
          type="button"
          className="scene-word"
          disabled={!visible.length}
          onClick={() => setChecked((old) => new Set([...old, ...visible.map((word) => word.term)]))}
        >
          全选当前范围
        </button>
        <button type="button" className="scene-word" disabled={!checked.size} onClick={() => setChecked(new Set())}>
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
                checked={checked.has(word.term)}
                onChange={(event) => {
                  const checkedNow = event.target.checked;
                  setChecked((old) => {
                    const updated = new Set(old);
                    if (checkedNow) updated.add(word.term);
                    else updated.delete(word.term);
                    return updated;
                  });
                }}
              />
              <VocabularyWord
                word={word.term}
                entry={ref}
                grid={cards}
                ipa={word.ipa}
                meaning={word.meaning}
                onOpen={() => start(visible, position)}
              >
                {cards && (
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={"查看 " + word.term + " 详情"}
                    title="词卡详情"
                    onClick={() => start(visible, position)}
                  >
                    <ChevronRight size={17} />
                  </button>
                )}
              </VocabularyWord>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
