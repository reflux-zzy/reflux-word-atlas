import { EudicLookup } from "../../ui/EudicLookup";
import { localDictionary, websterDictionary, type DictionaryEntry, type DictionaryProvider } from "../dictionary";
import { useCallback, useEffect, useRef, useState } from "react";
import { play, stopAudio } from "../../lib/audio";
import { useStore } from "../../store/store";
import { Speak } from "../../ui/Speak";
import { REVEAL_KEYS, useRevealShortcut } from "../../lib/revealShortcut";
import { createPortal } from "react-dom";
import { Sheet } from "../../ui/Sheet";


function DictionaryIllustrations({ images, word }: { images?: string[]; word: string }) {
  if (!images?.length) return null;
  return <div className="ethan-dictionary-illustrations">
    {[...new Set(images)].map((image) => <img key={image} src={image} alt={word + " 的词典插图"} />)}
  </div>;
}

export function LocalDictionary({ word, auto = false, onOpen, onClose, onSaveWord, saved, provider: initialProvider = localDictionary }: {
  word: string;
  auto?: boolean;
  onOpen?: () => void;
  onClose?: () => void;
  onSaveWord?: () => boolean;
  saved?: boolean;
  provider?: DictionaryProvider;
}) {
  const [saveFailed, setSaveFailed] = useState(false);
  const [provider, setProvider] = useState(initialProvider);
  const { accent, autoplay } = useStore((state) => state.settings);
  const [requested, setRequested] = useState(auto);
  const [entry, setEntry] = useState<DictionaryEntry | null>();
  const [showChinese, setShowChinese] = useState(false);
  const scope = useRef<HTMLDivElement>(null);
  const toggleChinese = useCallback(() => setShowChinese((shown) => !shown), []);
  useRevealShortcut(scope, toggleChinese);
  const close = useCallback(() => {
    setShowChinese(false);
    setRequested(false);
    onClose?.();
  }, [onClose]);

  useEffect(() => {
    if (!requested || !autoplay) return;
    void play(null, word, accent);
    return stopAudio;
  }, [requested, autoplay, word, accent]);

  useEffect(() => {
    if (!requested) return;
    const controller = new AbortController();
    setEntry(undefined);
    void provider.lookup(word, controller.signal)
      .then((result) => { if (!controller.signal.aborted) setEntry(result); })
      .catch(() => { if (!controller.signal.aborted) setEntry(null); });
    return () => controller.abort();
  }, [word, requested, provider]);

  return <>
    {!auto && <button type="button" className="scene-word" onClick={() => {
      onOpen?.();
      setEntry(undefined);
      setRequested(true);
    }}>本地词典</button>}
    {!auto && <EudicLookup key={word} term={word} />}
    {requested && createPortal(
      <Sheet open onClose={close} label={word + " · " + provider.label} className="ethan-dictionary-sheet">
        <div ref={scope} className="ethan-dictionary-content">
          <div className="chips dictionary-tools" role="group" aria-label="词典工具">{[localDictionary, websterDictionary].map((item) => <button key={item.id} type="button" className={"chip-btn" + (provider.id === item.id ? " is-on" : "")} aria-pressed={provider.id === item.id} onClick={() => setProvider(item)}>{item.label}</button>)}<EudicLookup key={word} term={word} /></div>
          <div className="dictionary-heading">
            <h2 className="display" lang="en">{word}</h2>
            <Speak url={null} text={word} accent={accent} size="sm" />
          </div>
          {provider.id === "webster" && <p className="ngsl-count">英英词典 · 本词典不含中文释义，需要中文可切换朗文。</p>}
          {onSaveWord && <button type="button" className={saved ? "chip-btn is-on" : "chip-btn"}
            disabled={saved} onClick={() => setSaveFailed(!onSaveWord())}>
            {saved ? "✓ 已加入生词本" : "加入生词本"}
          </button>}
          {saveFailed && !saved && <span role="alert">保存失败，请重试</span>}
          {entry === undefined && <p role="status">正在查{provider.label}…</p>}
          {entry === null && <p>该词典未配置、未找到词条或读取失败。你可以切换另一本，或<a className="scene-word"
            href={"https://dictionary.cambridge.org/search/direct/?datasetsearch=english&q=" + encodeURIComponent(word)}
            target="_blank" rel="noreferrer">在剑桥词典查找</a></p>}
          {entry && <>
            {(entry.ipa || entry.usIpa || entry.partsOfSpeech.length > 0) && <p className="ethan-dictionary-pronunciation">
              {entry.ipa && <span className="ipa">/{entry.ipa}/</span>}
              {entry.usIpa && <span className="ipa">美 /{entry.usIpa}/</span>}
              {entry.partsOfSpeech.length > 0 && <span lang="en">{entry.partsOfSpeech.join(" · ")}</span>}
            </p>}
            {entry.senses.some((sense) => sense.translations.length > 0) && <p className="ngsl-count">
              <kbd>{REVEAL_KEYS}</kbd> {showChinese ? "隐藏中文" : "显示中文"}
            </p>}
            <DictionaryIllustrations images={entry.illustrations} word={word} />
            <ol className="ethan-dictionary-senses">
              {entry.senses.map((sense, index) => <li key={index}>
                {sense.definitions.map((definition) => <p key={definition} lang="en">{definition}</p>)}
                {showChinese && sense.translations.map((translation) => <p className="ngsl-count" key={translation} lang="zh-CN">{translation}</p>)}
                {!!sense.notes?.length && <details><summary>同义词与相关词</summary>{sense.notes.map((note, i) => <p key={i} style={{ whiteSpace: "pre-line" }}>{note}</p>)}</details>}
                <DictionaryIllustrations images={sense.illustrations} word={word} />
                {sense.examples.length > 0 && <ul lang="en">
                  {sense.examples.map((example) => <li key={example}>{example}</li>)}
                </ul>}
              </li>)}
            </ol>
            {entry.sections?.map((section, index) => <details key={index}><summary>{section.label}</summary><p style={{ whiteSpace: "pre-line" }}>{section.text}</p></details>)}
            {entry.examples.length > 0 && <details>
              <summary>更多例句（{entry.examples.length}）</summary>
              <ul lang="en">{entry.examples.map((example) => <li key={example}>{example}</li>)}</ul>
            </details>}
          </>}
        </div>
      </Sheet>, document.body,
    )}
  </>;
}
