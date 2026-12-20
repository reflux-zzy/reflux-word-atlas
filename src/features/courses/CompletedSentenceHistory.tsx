import { useEffect, useId, useRef, useState } from "react";
import type { StudySentence } from "./sentenceStudy";
import type { SpellingResult } from "./studyStorage";
import { LookupText } from "../../ui/LookupText";
import { REVEAL_KEYS } from "../../lib/revealShortcut";

export function CompletedSentenceHistory({ sentences, completed, current, showChinese, toggleChinese, onPlay, onLookup, onUnknown }: {
  sentences: StudySentence[]; completed: Partial<Record<number, SpellingResult>>; current: number;
  showChinese: boolean; toggleChinese: () => void; onPlay: (sentence: StudySentence) => void;
  onLookup: (id: string) => void; onUnknown: (word: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const viewport = useRef<HTMLOListElement>(null);
  const id = useId();
  const history = sentences.flatMap((sentence, index) => index < current && completed[index] ? [{ sentence, index }] : []);
  const latest = history.at(-1)?.index;
  useEffect(() => {
    if (expanded && viewport.current) viewport.current.scrollTop = viewport.current.scrollHeight;
  }, [expanded, latest, showChinese]);
  if (!history.length) return null;
  return <aside className="ethan-previous-sentence" aria-label="已完成句子">
    <div className="ethan-history-toolbar">
      <span className="eyebrow">{expanded ? "已完成句子" : "上一句"}</span>
      <button type="button" className="scene-word" aria-expanded={expanded} aria-controls={id}
        onClick={() => setExpanded((value) => !value)}>{expanded ? "收起历史" : `展开已完成句子（${history.length}）`}</button>
      <button type="button" className="scene-word" onClick={toggleChinese}>{showChinese ? "隐藏中文" : "显示中文"} <kbd>{REVEAL_KEYS}</kbd></button>
      {!expanded && <button type="button" className="scene-word" aria-label={`重听已完成的第 ${latest! + 1} 句`}
        onClick={() => onPlay(history.at(-1)!.sentence)}>重听</button>}
    </div>
    <ol ref={viewport} id={id} className={"ethan-history-list" + (expanded ? " is-expanded" : "")} tabIndex={expanded ? 0 : undefined}
      aria-label={expanded ? "向上滚动查看更早的已完成句子" : "上一句内容"}>
      {(expanded ? history : history.slice(-1)).map(({ sentence, index }) => <li key={index} data-sentence-index={index}>
        {expanded && <span className="eyebrow">{sentence.group} · 第 {index + 1} 句</span>}
        <p lang="en"><LookupText text={sentence.en} onLookup={onLookup} onUnknown={onUnknown} /></p>
        {showChinese && sentence.zh && <p className="ngsl-count" lang="zh-CN">{sentence.zh}</p>}
        {expanded && <button type="button" className="scene-word" aria-label={`重听已完成的第 ${index + 1} 句`} onClick={() => onPlay(sentence)}>重听</button>}
      </li>)}
    </ol>
  </aside>;
}
