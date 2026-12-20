import { WordSources } from "./WordSources";
import { useEffect, useRef, useState } from "react";
import { REVEAL_KEYS, useRevealShortcut } from "../lib/revealShortcut";
import { Bookmark, BookmarkCheck, Lightbulb, Share2 } from "lucide-react";
import type { Entry, WordRef } from "../atlas/types";
import { useAtlas } from "../atlas/context";
import { splitHighlight, splitPair } from "../lib/text";
import { formatInterval } from "../store/srs";
import { wordStatus } from "../store/wordStatus";
import { toggleBookmark, useStore } from "../store/store";
import { WordStatusActions } from "./WordStatusActions";
import { Illustration } from "./Illustration";
import { Speak } from "./Speak";
import { LookupText } from "./LookupText";
import { shareWord } from "./share";
import { countability, ngslRank, WordForms, WordLinks } from "../features/vocabulary/WordExtras";
import { openWord } from "../lib/router";
import { matchesPos } from "../features/vocabulary/wordSenses";
import { LocalDictionary } from "../features/dictionary/LocalDictionary";
import { AudioOccurrences } from "./AudioOccurrences";

export function Highlight({ text, word }: { text: string; word: string }) {
  const parts = splitHighlight(text, word);
  if (!parts) return <>{text}</>;
  return (
    <>
      {parts[0]}
      <mark>{parts[1]}</mark>
      {parts[2]}
    </>
  );
}

export function Pronounce({ entry, refw }: { entry: Entry; refw: WordRef | Entry }) {
  const atlas = useAtlas();
  const accent = useStore((s) => s.settings.accent);
  const both = entry.uk && entry.us && entry.uk !== entry.us;
  const items: ["uk" | "us", string, string][] = both
    ? [["uk", "英", entry.uk], ["us", "美", entry.us]]
    : [[accent, accent === "uk" ? "英" : "美", entry.uk || entry.us]];
  return (
    <div className="pron">
      {(accent === "us" ? [...items].reverse() : items).map(([acc, label, ipa]) => (
        <Speak
          key={acc}
          url={atlas.audio(refw, acc)}
          text={entry.w}
          accent={acc}
          size="sm"
          label={
            <>
              <em>{label}</em>
              {ipa ? <span className="ipa">{ipa}</span> : <span>朗读</span>}
            </>
          }
        />
      ))}
    </div>
  );
}

export function EntryView({ entry, mode = "detail", eager = true, preferredPos, onLookupWord = openWord, context, extraOccurrences }: { entry: Entry; mode?: "detail" | "intro" | "reveal"; eager?: boolean; preferredPos?: string; onLookupWord?: (id: string) => void; context?: React.ReactNode; extraOccurrences?: React.ReactNode }) {
  const atlas = useAtlas();
  const [shownFor, setShownFor] = useState<string | null>(null);
  const [lookupWord, setLookupWord] = useState<string | null>(null);
  const showChinese = shownFor === entry.id;
  const toggleChinese = () => setShownFor((id) => id === entry.id ? null : entry.id);
  const revealScope = useRef<HTMLElement>(null);
  useEffect(() => setShownFor(null), [entry.id]);
  useRevealShortcut(revealScope, toggleChinese);
  const ref = atlas.byId.get(entry.id);
  const senses = preferredPos ? [...entry.senses].sort((a, b) =>
    Number(matchesPos(b.pos, preferredPos)) - Number(matchesPos(a.pos, preferredPos))
  ) : entry.senses;
  const rank = atlas.kind === "open" ? ngslRank(entry.id) : undefined;
  const status = useStore((s) => wordStatus(s.progress, entry.id));
  const card = useStore((s) => s.progress.cards[entry.id]);
  const saved = useStore((s) => s.progress.bookmarks.includes(entry.id));
  const accent = useStore((s) => s.settings.accent);
  const topicIdx = atlas.topics.findIndex((t) => t[0] === entry.topic);
  const topic = atlas.topics[topicIdx];
  const exUrls = [atlas.audio(entry, "ex"), atlas.audio(entry, "ex2")];
  const famLinks = entry.fam.map((f) => {
    const w = f.replace(/\s*\(.*\)\s*$/, "").trim().toLowerCase();
    const hit = atlas.words.find((x) => x.word.toLowerCase() === w);
    return { label: f, id: hit?.id };
  });

  return (
    <article ref={revealScope} className={`entry entry-${mode}`}>
      <div className="entry-art">
        <Illustration src={atlas.img(entry)} word={entry.w} topic={topicIdx} eager={eager} alt={`${entry.w} 插画`} />
      </div>
      <div className="entry-body">
        <header className="entry-head">
          <div className="entry-tags">
            <span className={`chip chip-level lv-${entry.cefr}`}>{entry.cefr}</span>
            {rank && <span className="chip">NGSL 词频 #{rank.toLocaleString()}</span>}
            {topic && <span className="chip">{topic[1]}</span>}
            {status && <span className={`chip chip-status ${status === "已掌握" ? "is-done" : ""}`}>{status}</span>}
          </div>
          {mode === "detail" && (
            <div className="entry-actions">
              <button className={`icon-btn ${saved ? "is-on" : ""}`} onClick={() => toggleBookmark(entry.id)} aria-pressed={saved} aria-label={saved ? "取消收藏" : "收藏"} title={saved ? "取消收藏" : "收藏"}>
                {saved ? <BookmarkCheck size={19} /> : <Bookmark size={19} />}
              </button>
              <button className="icon-btn" onClick={() => shareWord(atlas, entry)} aria-label="生成分享卡片" title="生成分享卡片">
                <Share2 size={19} />
              </button>
            </div>
          )}
        </header>
        {ref && (
          <p className="specimen">
            № {String(ref.order + 1).padStart(4, "0")}
            <i />
            Word Atlas
          </p>
        )}
        <h2 className="headword" lang="en">
          {entry.w}
        </h2>
        <div className="entry-pronunciation-row">
          <Pronounce entry={entry} refw={ref ?? entry} />
          {mode === "detail" && <WordStatusActions id={entry.id} word={entry.w} />}
        </div>
        {context}
        <button type="button" className="translation-toggle" onClick={toggleChinese} aria-pressed={showChinese} title="按 · / ` 键切换全部中文">
          {showChinese ? "隐藏全部中文" : "显示全部中文"} <kbd>{REVEAL_KEYS}</kbd>
        </button>

        <WordSources id={entry.id}/>
        <WordLinks word={entry.w} />
        <ol className="senses">
          {senses.map((s, i) => (
            <li key={`${entry.id}-${i}`}>
              <span className="pos">{s.pos}</span>
              {s.en && (
                <span className="en" lang="en">
                  {onLookupWord ? <LookupText text={s.en} onLookup={onLookupWord} onUnknown={setLookupWord} /> : s.en}
                  <Speak className="inline-voice" size="sm" url={null} text={s.en} label="英文释义"/>
                </span>
              )}
              {countability(s.pos, s.en) && <small className="word-countability">{countability(s.pos, s.en)}</small>}
              {showChinese && <span className="zh sense-translation" lang="zh-CN">{s.zh}</span>}
            </li>
          ))}
        </ol>

        <WordForms entry={entry} />
        {entry.ex.length > 0 && (
          <section className="block">
            <h3 className="eyebrow">例句</h3>
            <ul className="examples">
              {entry.ex.map((x, i) => (
                <li key={`${entry.id}-${i}`}>
                  {entry.ex.length > 1 && <span className={`ex-tag ${i ? "is-ielts" : ""}`}>{i ? "雅思语境" : "日常"}</span>}
                  <p className="ex-en" lang="en">
                    {onLookupWord ? <LookupText text={x.en} highlight={entry.w} onLookup={onLookupWord} onUnknown={setLookupWord} /> :
                      <Highlight text={x.en} word={entry.w} />}
                    <Speak url={exUrls[i] ?? null} text={x.en} accent={i === 1 && exUrls[1] ? "us" : accent} size="sm" className="ex-speak" />
                  </p>
                  {showChinese && <p className="ex-zh" lang="zh-CN">{x.zh}</p>}
                </li>
              ))}
            </ul>
          </section>
        )}

        <AudioOccurrences word={entry.w} extra={extraOccurrences} />
        {entry.col.length > 0 && (
          <section className="block">
            <h3 className="eyebrow">常用搭配</h3>
            <ul className="collocations">
              {entry.col.map((c) => {
                const { en, zh } = splitPair(c);
                return (
                  <li key={c}>
                    <span lang="en">{en}</span>
                    {showChinese && zh && <small>{zh}</small>}
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {(famLinks.length > 0 || entry.syn.length > 0 || entry.ant.length > 0) && (
          <section className="block relations">
            {famLinks.length > 0 && (
              <div>
                <h3 className="eyebrow">词族</h3>
                <p>
                  {famLinks.map((f) =>
                    f.id && mode === "detail" ? (
                      <button key={f.label} className="link" onClick={() => openWord(f.id!)}>
                        {f.label}
                      </button>
                    ) : (
                      <span key={f.label}>{f.label}</span>
                    ),
                  )}
                </p>
              </div>
            )}
            {entry.syn.length > 0 && (
              <div>
                <h3 className="eyebrow">近义</h3>
                <p>{entry.syn.map((s) => <span key={s}>{s}</span>)}</p>
              </div>
            )}
            {entry.ant.length > 0 && (
              <div>
                <h3 className="eyebrow">反义</h3>
                <p>{entry.ant.map((s) => <span key={s}>{s}</span>)}</p>
              </div>
            )}
          </section>
        )}

        {entry.tip && (
          <aside className="tip">
            <Lightbulb size={17} strokeWidth={1.8} />
            <p>{entry.tip}</p>
          </aside>
        )}

        {entry.note && <p className="usage-note">用法提醒：{entry.note}</p>}

        {mode === "detail" && card && (
          <p className="memory-note">
            {card.due <= Date.now() ? "现在可以复习" : `下次复习 ${formatInterval(card.due - Date.now())}后`} · 记忆稳定度 {card.s < 1 ? "<1" : Math.round(card.s)} 天 · 已复习 {card.reps} 次
          </p>
        )}
      </div>
      {lookupWord && <LocalDictionary key={lookupWord} word={lookupWord} auto onClose={() => setLookupWord(null)} />}
    </article>
  );
}
