import { personalReviewMessage } from "../vocabulary/collectWords";
import { CoursePreview } from "./CoursePreview";
import { trackPlayback } from "../../lib/activity";
import { Reader, ReaderRow, ReaderSize, ReaderTools } from "../../ui/Reader";
import { sentenceState, setSentenceState } from "./sentenceReviewState";
import { CourseVocabulary } from "../vocabulary/CourseVocabulary";
import { rememberVocabulary, vocabularyItems, vocabularyKey } from "../vocabulary/vocabulary";
import { loadReadingPreferences, loadSpellingResults, readStudyValue, saveStudyValue } from "./studyStorage";
import { sentenceIndex } from "./identity";
import { wordStatuses, setWordStatus } from "../../store/session";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { Bookmark, Volume2 } from "lucide-react";
import { playingSentence, sentenceBookmarked, toggleSentenceBookmark } from "./reading";
import { useAtlas } from "../../atlas/context";
import { useRevealShortcut } from "../../lib/revealShortcut";
import { go, openWord, useLocation } from "../../lib/router";
import { useCourseCatalog } from "./useCourseCatalog";
import { prepareCourse, type CourseReference, type PreparedCourse } from "./sourceAdapter";
import { play as playVoice, stopAudio } from "../../lib/audio";
import { store, useStore } from "../../store/store";
import { backfillCourseWords, toggleCourseReview } from "../../store/learningEvents";
import { resolveWord } from "../../lib/wordLookup";
import { toast } from "../../ui/Toast";
import { escapeRegex } from "./ethanVocabulary";
import { EthanReview } from "./EthanReview";
import { EthanSentenceStudy, type EthanStudyProps } from "./EthanSentenceStudy";
import { addSpellingCards, sentenceReviewKey } from "../dictation/ethanSpelling";
import type { AudioRange } from "./sentenceStudy";
import { SceneTabs } from "../scenes/SceneTabs";
import { LookupText } from "../../ui/LookupText";
import { LocalDictionary } from "../dictionary/LocalDictionary";
import { importedReviewCards, reviewSource } from "./ethanLibrary";

export function EthanLesson() {
  const { route } = useLocation();
  const preview = route.page === "course-preview";
  const library = route.page === "ethan-lesson" || route.page === "course-preview" ? route.library : undefined;
  const catalog = useCourseCatalog(library);
  const { tracks, selectionKey, series, wordmap, coverage } = catalog;
  const [preferred, setPreferred] = useState(() => Number(readStudyValue(selectionKey)) || 1);
  useEffect(() => { setPreferred(Number(readStudyValue(selectionKey)) || 1); }, [selectionKey]);
  const vocabulary = route.page === "ethan-lesson" ? route.vocabulary : undefined;
  const [courseVocabulary, setCourseVocabulary] = useState(vocabulary === "all");
  const episode = tracks.find((track) => track.studyId === preferred) ?? tracks[0];
  return (
    <div className="page ngsl-page">
      <header className="page-head"><h1 className="display">课程学习</h1></header>
      <SceneTabs ethan />
      <label className="ethan-jump scene-picker ethan-episode-picker">
        {series} 分集
        <select value={episode?.studyId ?? ""} onChange={(event) => {
          const id = Number(event.target.value);
          setPreferred(id);
          setCourseVocabulary(false);
          saveStudyValue(selectionKey, id);
        }}>
          {tracks.map(({ studyId, title, number }) => <option key={studyId} value={studyId}>
            {String(number).padStart(2, "0")} {title}
          </option>)}
        </select>
      </label>
      <div className="chips scene-picker">
        <button className="chip-btn" type="button" disabled={!episode || tracks.indexOf(episode) <= 0} onClick={() => { const target = tracks[tracks.indexOf(episode!) - 1]; setPreferred(target.studyId); setCourseVocabulary(false); saveStudyValue(selectionKey, target.studyId); }}>上一章</button>
        <button className="chip-btn" type="button" disabled={!episode || tracks.indexOf(episode) >= tracks.length - 1} onClick={() => { const target = tracks[tracks.indexOf(episode!) + 1]; setPreferred(target.studyId); setCourseVocabulary(false); saveStudyValue(selectionKey, target.studyId); }}>下一章</button>
        <button className={"chip-btn" + (courseVocabulary ? " is-on" : "")} type="button" aria-pressed={courseVocabulary} onClick={() => setCourseVocabulary(!courseVocabulary)}>{courseVocabulary ? "返回章节学习" : "课程生词本"}</button>
      </div>
      {coverage && <p className="ngsl-count">
        已导入 {tracks.length} 集 · 原站统计 {coverage.uniqueWords.toLocaleString()} 个不同拼写 ·
        与 NGSL 同拼写 {coverage.exact.toLocaleString()} 词，词形还原后覆盖 {coverage.ngslCovered.toLocaleString()} / {coverage.ngslTotal.toLocaleString()} 个词元
        {" · "}<a className="scene-word" href={catalog.coverageUrl} download>下载对照表</a>
      </p>}
      {courseVocabulary ? <><p className="ngsl-count">汇总本课程已记录的各章生词，同一个词合并展示，学习状态共享；未打开章节的旧记录需进入对应章节后补入。</p><CourseVocabulary library={library} course="all" wordmap={wordmap} segments={[]} courses={tracks.map((t) => ({ id: String(t.studyId), title: t.title, lessonUrl: t.lessonUrl }))} play={async () => {}} onOpenCourse={(id) => { setPreferred(Number(id)); saveStudyValue(selectionKey, Number(id)); setCourseVocabulary(false); }} /></> : episode ? <EthanEpisode initialVocabulary={vocabulary === String(episode.studyId)} initialPreview={preview} key={episode.studyId} reference={episode} wordmap={wordmap} />
        : <p role="status">正在读取导入课程；若尚未导入，请点击「导入音频」。</p>}
    </div>
  );
}

function EthanEpisode({ reference, wordmap, initialPreview, initialVocabulary }: { initialVocabulary:boolean; initialPreview:boolean; reference: CourseReference; wordmap: Readonly<Record<string, string>> }) {
  const atlas = useAtlas();
  const { studyId: id, lessonUrl, audioUrl, series } = reference;
  const [prepared, setPrepared] = useState<PreparedCourse>();
  const lesson = prepared?.lesson;
  const groups = prepared?.groups ?? [];
  const sentences = prepared?.sentences ?? [];
  const saved = useStore((state) => state.progress.ethanCards);
  const progress = useStore((state) => state.progress);
  const words = useMemo(() => new Map(atlas.words.map((word) => [word.word.toLowerCase(), word])), [atlas]);
  const learningIds = useMemo(() => new Set([...wordStatuses(progress)]
    .filter(([, status]) => status === "学习中").map(([id]) => id)), [progress]);
  const [readingPreferences, setReadingPreferences] = useState(loadReadingPreferences);
  const { fontSize: readingSize, showMarks: readingMarks } = readingPreferences;
  useEffect(() => {
    const next = loadReadingPreferences();
    setReadingPreferences((current) => current.fontSize === next.fontSize && current.showMarks === next.showMarks ? current : next);
  }, [progress.studyRecords]);
  const [playingIndex, setPlayingIndex] = useState(-1);
  const [bookmarkTarget, setBookmarkTarget] = useState<string>();
  const readingRoot = useRef<HTMLDivElement>(null);
  const saveError = useStore((state) => state.saveError);
  const [error, setError] = useState("");
  const [audioError, setAudioError] = useState("");
  const [audioDuration, setAudioDuration] = useState<number>();
  type Mode = "passage" | "sentence" | "vocabulary" | "preview";
  const [mode, changeMode] = useState<Mode>(initialPreview?"preview":initialVocabulary?"vocabulary":"sentence");
  useEffect(()=>{changeMode(current=>initialPreview ? "preview" : current==="preview" ? "sentence" : current)},[initialPreview]);
  function setMode(next:Mode) {
    changeMode(next);
    if((next==="preview")!==initialPreview) {
      go({page:next==="preview"?"course-preview":"ethan-lesson",library:reference.collectionId==="ethan"?undefined:reference.collectionId},null,true);
    }
  }
  const [studyVersion, setStudyVersion] = useState(0);
  const [reviewing, setReviewing] = useState(false);
  // Refresh on entering/leaving study modes, not on every audio timeupdate render.
  const spellingResults = useMemo(() => loadSpellingResults(String(id)), [id, mode, reviewing, progress.studyRecords]);
  const cards = useMemo(() => {
    if (!prepared) return new Map();
    const cards = importedReviewCards(prepared.sentences, atlas, wordmap, String(id));
    for (const [key, card] of prepared.extraCards) cards.set(key, card);
    addSpellingCards(cards, prepared.sentences, words, wordmap, String(id));
    return cards;
  }, [id, prepared, atlas, wordmap, words]);
  useEffect(() => {
    if (!prepared) return;
    const ids = Object.keys(saved).flatMap((key) => {
      // Sentence enrollment does not imply every word in that sentence is unfamiliar.
      if (sentenceReviewKey(key)) return [];
      const card = cards.get(key);
      const word = card && resolveWord((card.headword ?? card.text).toLowerCase(), words, wordmap);
      return word ? [word.id] : [];
    });
    for (const key of Object.keys(saved)) {
      if (sentenceReviewKey(key)) continue;
      const item = cards.get(key); if (!item) continue;
      const source = reviewSource(item,sentences,String(id));
      if (!source) continue;
      const matched = resolveWord((item.headword ?? item.text).toLowerCase(), words, wordmap);
      rememberVocabulary({ word: matched?.word ?? item.headword ?? item.text, wordId: matched?.id, ...source, reason: "manual" }, true);
    }
    const currentProgress = store.get().progress;
    const statuses = wordStatuses(currentProgress);
    const seen = new Set<string>();
    sentences.forEach((source, at) => {
      for (const token of source.en.toLowerCase().match(/[a-z]+(?:['’][a-z]+)*/g) ?? []) {
        const word = resolveWord(token, words, wordmap);
        if (!word || statuses.get(word.id) !== "学习中" || seen.has(word.id)) continue;
        seen.add(word.id);
        rememberVocabulary({ word: word.word, wordId: word.id, course: String(id), index: sentenceIndex(source, at), sentence: source.en, start: source.start, end: source.end, reason: "history" }, true);
      }
    });
    const current = store.get().progress;
    const next = backfillCourseWords(current, ids);
    if (next !== current) store.progress(() => next);
  }, [prepared, cards, saved, words, wordmap]);
  const [position, setPosition] = useState(0);
  const [selected, setSelected] = useState<{ index: number; paragraph?: number }>();
  const [readingLookup, setReadingLookup] = useState<{ word: string; paragraph: number }>();
  const source = readingLookup && sentences[readingLookup.paragraph];
  const matched = readingLookup && resolveWord(readingLookup.word.toLowerCase(), words, wordmap);
  const readingItem = readingLookup && source && {
    word: matched?.word ?? readingLookup.word, wordId: matched?.id, course: String(id),
    index: sentenceIndex(source, readingLookup.paragraph), sentence: source.en,
    start: source.start, end: source.end, reason: "manual",
  };
  const readingKey = readingItem && vocabularyKey(readingItem);
  const alreadySaved = (records: typeof progress.studyRecords) =>
    !!readingKey && vocabularyItems(records).some(item => vocabularyKey(item) === readingKey);
  const [showChinese, setShowChinese] = useState(false);
  const revealScope = useRef<HTMLDivElement>(null);
  const toggleChinese = () => setShowChinese((shown) => !shown);
  useRevealShortcut(revealScope, toggleChinese);
  const player = useRef<HTMLAudioElement>(null);
  const playRequest = useRef(0);
  const segment = useRef<{ end: number; fallback: () => void } | null>(null);
  useEffect(() => () => {
    playRequest.current++;
  }, []);

  const passage = groups[position];
  const phrase = selected && passage?.vocabulary[selected.index];
  const card = phrase && cards.get(phrase.id);
  const added = !!card && Object.hasOwn(saved, card.id);
  const word = phrase?.headword && atlas.words.find((entry) => entry.word.toLowerCase() === phrase.headword);
  const image = word ? atlas.img(word, "thumb") : null;
  const targets = passage?.vocabulary.map(({ text }) => escapeRegex(text)).join("|");
  const pattern = targets ? new RegExp("\\b(" + targets + ")\\b", "gi") : /(?!)/;
  const bookmarkedSentences = sentences.filter((sentence) => sentenceBookmarked(progress, String(id), sentence));

  useEffect(() => {
    if (!bookmarkTarget || mode !== "passage") return;
    const target = Array.from(readingRoot.current?.querySelectorAll<HTMLElement>("[data-sentence-id]") ?? [])
      .find((element) => element.dataset.sentenceId === bookmarkTarget);
    if (target) {
      target.scrollIntoView({ block: "center", behavior: "smooth" });
      target.focus({ preventScroll: true });
      setBookmarkTarget(undefined);
    }
  }, [bookmarkTarget, position, mode]);

  const syncPlayingSentence = (audio: HTMLAudioElement) => {
    setPlayingIndex(audio.paused || audio.ended ? -1 : playingSentence(sentences, audio.currentTime));
  };

  useEffect(() => {
    const controller = new AbortController();
    fetch(lessonUrl, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("找不到本机课程文件。");
        const data = await response.json();
        if (!controller.signal.aborted) setPrepared(prepareCourse(reference, data));
      })
      .catch((error) => {
        if (!controller.signal.aborted) setError(error instanceof Error ? error.message : "找不到可用的本机课程。");
      });
    return () => controller.abort();
  }, [lessonUrl, id]);

  useEffect(()=>{ if(player.current) return trackPlayback(player.current); },[lesson]);
  const play = async ({ start, end, en }: AudioRange & { en: string }, manual = false) => {
    const audio = player.current;
    const request = ++playRequest.current;
    stopAudio();
    setPlayingIndex(-1);
    setAudioError("");

    const unavailable = () => {
      if (request !== playRequest.current) return;
      segment.current = null;
      audio?.pause();
      setPlayingIndex(-1);
      if (manual) {
        setAudioError("缺少原声，正在请求本地 AI 朗读…");
        void playVoice(null, en, "us", 1, undefined, undefined, undefined, false, true).then(result => {
          if (request === playRequest.current) setAudioError(result === "failed" ? "本地 AI 朗读不可用。" : "");
        });
      } else setAudioError("这段原声无法播放，可以继续阅读。");
    };

    if (!audio || audio.error || (Number.isFinite(audio.duration) && end > audio.duration + 0.25)) {
      unavailable();
      return;
    }

    // Leave room for the onset of the first word without replaying the previous cue.
    const previousEnd = lesson?.lines.reduce((end, cue) => cue.end <= start ? Math.max(end, cue.end) : end, 0) ?? 0;
    const playbackStart = Math.max(previousEnd, start - 0.35, 0);
    audio.pause();
    segment.current = { end, fallback: unavailable };
    try {
      audio.currentTime = playbackStart;
      await audio.play();
    } catch {
      unavailable();
    }
  };

  const playPassage = () => {
    if (!lesson || !passage) return;
    void play({
      start: lesson.lines[passage.breaks[0]].start,
      end: lesson.lines[passage.breaks.at(-1)! - 1].end,
      en: lesson.lines.slice(passage.breaks[0], passage.breaks.at(-1)).map(({ en }) => en).join(" "),
    }, true);
  };

  const changePassage = (next: number) => {
    if (next === position) return;
    pauseAudio();
    setPosition(next);
    setSelected(undefined);
    setReadingLookup(undefined);
  };

  const pauseAudio = () => {
    playRequest.current++;
    player.current?.pause();
    segment.current = null;
    setPlayingIndex(-1);
  };

  const toggleReview = async (id: string) => {
    const item = cards.get(id);
    const word = item && resolveWord((item.headword ?? item.text).toLowerCase(), words, wordmap);
    const result = toggleCourseReview(store.get().progress, id, word?.id);
    store.progress(() => result.progress);
    const sentenceKey = sentenceReviewKey(id);
    if (sentenceKey) setSentenceState(sentenceKey, result.added ? "active" : "removed");
    if (!result.added) return toast("已移出课程复习");
    if (sentenceKey) return toast("已加入整句复习");
    if (!item) return toast("已加入课程复习");
    const term = word?.word ?? item.headword ?? item.text;
    const source = reviewSource(item, sentences, String(reference.studyId));
    const saved = source && rememberVocabulary(
      { ...source, word: term, wordId: word?.id, reason: "manual" },
      false, term.toLowerCase() === item.text.toLowerCase() ? item.meaning : "",
    );
    if (word) return toast(word.word + " 已加入课程复习，并进入学习中");
    await saved;
    const current = store.get().progress;
    if (current.datasetId === result.progress.datasetId && Object.hasOwn(current.ethanCards,id))
      toast(personalReviewMessage(current,term,!!saved));

  };

  const remember = (id: string) => {
    if (sentenceReviewKey(id) && sentenceState(id).status === "removed") return;
    if (sentenceReviewKey(id) && sentenceState(id).status === "mastered") setSentenceState(id, "active");
    store.progress((progress) => {
      if (Object.keys(progress.ethanCards).some((saved) => saved === id || sentenceReviewKey(saved) === id)) return progress;
      return { ...progress, ethanCards: { ...progress.ethanCards, [id]: null } };
    });
  };

  const study: EthanStudyProps = {
    episodeId: String(id), wordmap, sentences, reviewCards: cards, showChinese, toggleChinese,
    play, pause: pauseAudio, toggleReview, remember,
    linkedReviewBeforeCompletion: prepared?.linkedReviewBeforeCompletion,
  };

  const definition = phrase && (
    <div className="ethan-definition" aria-label="语境释义">
      {image && <img src={image} alt="" />}
      <div>
        <strong lang="en">{phrase.text}</strong>
        <p lang="en">{phrase.meaning}</p>
        <div className="scene-listening-actions">
          {card && <button className="btn btn-ghost" type="button" aria-pressed={added}
            onClick={() => toggleReview(card.id)}>{added ? "已加入复习 · 移出" : "加入复习"}</button>}
          {word ? <button className="scene-word" type="button" onClick={() => {
            pauseAudio();
            openWord(word.id);
          }}>看词光卡片 · {word.word}</button> : <LocalDictionary key={phrase.id} word={phrase.headword ?? phrase.text} />}
        </div>
      </div>
    </div>
  );

  return (
    <div ref={lesson ? revealScope : undefined}>
      {error && <p role="alert">{error}</p>}
      {saveError && <p role="alert">浏览器暂时无法保存学习进度。</p>}
      {lesson && passage && (
        <>
          <section className="panel scene-listening ethan-lesson" aria-label="原版音频">
            <h2>原版音频</h2>
            <audio ref={player} controls preload="metadata" src={audioUrl}
              aria-label={reference.title + " 原版音频"}
              onSeeking={(event) => {
                syncPlayingSentence(event.currentTarget);
                if (player.current && segment.current &&
                    player.current.currentTime >= segment.current.end) segment.current = null;
              }}
              onPlay={(event) => syncPlayingSentence(event.currentTarget)}
              onPlaying={(event) => syncPlayingSentence(event.currentTarget)}
              onPause={() => setPlayingIndex(-1)}
              onEnded={(event) => {
                setPlayingIndex(-1);
                const active = segment.current;
                segment.current = null;
                if (active && active.end > event.currentTarget.duration + 0.25) active.fallback();
              }}
              onError={() => {
                setPlayingIndex(-1);
                if (segment.current) segment.current.fallback();
                else setAudioError("原声音频无法加载，可以继续阅读。");
              }}
              onLoadedMetadata={(event) => setAudioDuration(event.currentTarget.duration)}
              onTimeUpdate={() => {
                const audio = player.current;
                if (audio && segment.current && audio.currentTime >= segment.current.end) {
                  segment.current = null;
                  audio.pause();
                }
                if (audio) syncPlayingSentence(audio);
              }} />
            {audioError && <p role="alert">{audioError}</p>}
            {audioDuration !== undefined && lesson.lines.at(-1)!.end > audioDuration + 1 &&
              <p className="ngsl-count">原站音频短于字幕，分段阅读时可点击缺少原声的句子，使用本地 AI 朗读。</p>}
            {lesson.source && <p className="ngsl-count">
              <a href={lesson.source} target="_blank" rel="noreferrer">去 {lesson.author} 原站拼写、跟读 ↗</a>
            </p>}
          </section>
          {cards.size > 0 && <EthanReview study={study} series={series} onRoundChange={setReviewing} showMixedReview={mode !== "vocabulary"} />}
          {!reviewing && <div className="chips scene-picker" role="group" aria-label={series + " 学习模式"}>
            <button className={"chip-btn" + (mode === "preview" ? " is-on" : "")} type="button"
              aria-pressed={mode === "preview"} onClick={() => { pauseAudio(); setMode("preview"); }}>课前预习</button>
            <button className={"chip-btn" + (mode === "sentence" ? " is-on" : "")} type="button"
              aria-pressed={mode === "sentence"} onClick={() => { pauseAudio(); setMode("sentence"); }}>逐句学词</button>
            <button className={"chip-btn" + (mode === "passage" ? " is-on" : "")} type="button"
              aria-pressed={mode === "passage"} onClick={() => { pauseAudio(); setMode("passage"); }}>分段阅读</button>
            <button className={"chip-btn" + (mode === "vocabulary" ? " is-on" : "")} type="button" aria-pressed={mode === "vocabulary"} onClick={() => { pauseAudio(); setMode("vocabulary"); }}>生词本</button>
          </div>}
          {mode === "preview" && !reviewing && prepared &&
            <CoursePreview data={prepared} reference={reference} wordmap={wordmap} enter={position=>{
              pauseAudio();
              if(position!==undefined) setStudyVersion(v=>v+1);
              setMode("sentence");
            }}/>}
          {mode === "vocabulary" && !reviewing && <CourseVocabulary library={reference.collectionId} course={String(id)} wordmap={wordmap} textUnits={sentences.map((s) => ({ course: String(id), text: s.en, start: s.start }))} play={play} segments={groups.map((g) => ({ label: g.title, indexes: sentences.flatMap((s, i) => s.group === g.title ? [sentenceIndex(s, i)] : []) }))} />}
          <div hidden={mode !== "sentence" || reviewing}>
            <EthanSentenceStudy key={studyVersion} {...study} active={mode === "sentence" && !reviewing} />
          </div>
          <div hidden={mode !== "passage" || reviewing}>
            <div className="chips scene-picker" role="group" aria-label="本集段落">
              {groups.map(({ title }, index) => (
                <button key={title} type="button" className={"chip-btn" + (position === index ? " is-on" : "")}
                  aria-pressed={position === index} onClick={() => changePassage(index)}>{title}</button>
              ))}
            </div>
            <section className="panel scene-listening" aria-labelledby="ethan-passage">
              <h2 id="ethan-passage">{passage.title}</h2>
              <div className="scene-listening-actions">
                <button className="btn btn-ghost" type="button" onClick={() => void playPassage()}>听这段</button>
                <ReaderSize size={readingSize} change={fontSize => setReadingPreferences(preferences => ({ ...preferences, fontSize }))} />
                <ReaderTools marks={readingMarks} onMarks={showMarks=>setReadingPreferences(p=>({...p,showMarks}))} translated={showChinese} toggle={toggleChinese}/>
              </div>
              <details className="reading-legend ngsl-count">
                <summary>标记说明</summary>
                <p>喇叭：重听本句 · 书签：收藏句子 · 淡底色：当前播放句 · 金色高亮：学习中单词 · 左侧竖线：最近一次未独立拼对（用过提示、看过原文或纠错）。点击单词可以查词。</p>
              </details>
              <details className="reading-bookmarks ngsl-count">
                <summary>本集收藏（{bookmarkedSentences.length}）</summary>
                {bookmarkedSentences.length ? <ul>{bookmarkedSentences.map((sentence) => <li key={sentence.id}>
                  <button type="button" className="scene-word" onClick={() => {
                    const next = groups.findIndex((group) => group.title === sentence.group);
                    if (next >= 0) changePassage(next);
                    setBookmarkTarget(sentence.id);
                  }}>{sentence.en}</button>
                </li>)}</ul> : <p>点击句旁书签收藏，之后可以从这里回到原句。收藏不影响复习安排。</p>}
              </details>
              <Reader key={position} material={"course:"+id+":"+position} root={readingRoot} size={readingSize}>
                {sentences.map((sentence, index) => {
                  if (sentence.group !== passage.title) return null;
                  const stableIndex = sentenceIndex(sentence, index);
                  const result = spellingResults[stableIndex];
                  const resultText = result === "corrected" ? "删改或拼错后完成" : result === "hint" ? "提示后完成"
                    : result === "original" ? "看原文后完成" : result === "independent" ? "独立拼完" : "";
                  const bookmarked = sentenceBookmarked(progress, String(id), sentence);
                  return <ReaderRow key={sentence.id ?? stableIndex} className={
                    (readingMarks && result && result !== "independent" ? " reading-needs-attention" : "") +
                    (playingIndex === index ? " reading-is-playing" : "")}
                    data-reading-text={sentence.en} data-reading-id={stableIndex} data-sentence-id={sentence.id} tabIndex={-1}
                    title={readingMarks && result && result !== "independent" ? resultText : undefined}
                    actions={<>
                    <button className="reading-icon" type="button" onClick={() => void play(sentence,true)}
                      title="重听本句" aria-label={`重听第 ${index + 1} 句`}><Volume2 size={17} aria-hidden="true" /></button>
                    <button className={"reading-icon" + (bookmarked ? " is-bookmarked" : "")} type="button"
                      title={bookmarked ? "取消收藏" : "收藏句子"} aria-label={`收藏第 ${index + 1} 句`} aria-pressed={bookmarked}
                      onClick={() => store.progress((progress) => toggleSentenceBookmark(progress, String(id), sentence))}>
                      <Bookmark size={16} fill={bookmarked ? "currentColor" : "none"} aria-hidden="true" />
                    </button>
                    </>}>
                    <p lang="en">
                      {sentence.en.split(pattern).map((part, partIndex) => {
                        const lookupText = <LookupText text={part} wordmap={wordmap} learningIds={readingMarks ? learningIds : undefined} onLookup={(wordId) => {
                          pauseAudio();
                          openWord(wordId);
                        }} onUnknown={(word) => {
                          pauseAudio();
                          setSelected(undefined);
                          setReadingLookup({ word, paragraph: index });
                        }} />;
                        if (partIndex % 2 === 0) return <Fragment key={partIndex}>{lookupText}</Fragment>;
                        const target = passage.vocabulary.findIndex(({ text }) => text.toLowerCase() === part.toLowerCase());
                        return <button className="scene-word" type="button" key={partIndex}
                          aria-pressed={selected?.index === target && selected.paragraph === index}
                          onClick={() => {
                            setReadingLookup(undefined);
                            setSelected({ index: target, paragraph: index });
                          }}>{lookupText}</button>;
                      })}
                    </p>
                    {selected?.paragraph === index && definition}
                    {readingLookup?.paragraph === index && <div className="ethan-definition" aria-label="查词结果">
                      <div>
                        <strong lang="en">{readingLookup.word}</strong>
                        <LocalDictionary key={readingKey} word={readingLookup.word}
                          saved={alreadySaved(progress.studyRecords)} onSaveWord={() => {
                            if (!readingItem) return false;
                            if (alreadySaved(store.get().progress.studyRecords)) return true;
                            void rememberVocabulary(readingItem);
                            if (!alreadySaved(store.get().progress.studyRecords)) return false;
                            if (matched) store.progress((p) => setWordStatus(p, matched.id, "学习中"));
                            return true;
                        }}
                          auto onClose={() => setReadingLookup(undefined)} />
                      </div>
                    </div>}
                    {showChinese && sentence.zh && <p className="ethan-translation">{sentence.zh}</p>}
                  </ReaderRow>;
                })}
              </Reader>
              {passage.vocabulary.length > 0 && <div className="ethan-vocabulary">
                <h2>本段单词和词组</h2>
                <div className="chips" lang="en">
                  {passage.vocabulary.map(({ text }, index) => (
                    <button key={text} type="button" className={"chip-btn" + (selected?.index === index ? " is-on" : "")}
                      aria-pressed={selected?.index === index} onClick={() => setSelected({ index })}>{text}</button>
                  ))}
                </div>
                {selected?.paragraph === undefined && definition}
              </div>}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
