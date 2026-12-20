import type { StudySentence } from "./sentenceStudy";
import { loadSpellingResults, readStudyValue, saveStudyValue, studyKeys, type SpellingResult } from "./studyStorage";
import { store, flush, type Progress } from "../../store/store";

export function subtitleMapping(old: StudySentence[], next: StudySentence[]) {
  return old.map((sentence) => next.flatMap((item, index) => item.start < sentence.end - 0.001 && item.end > sentence.start + 0.001 ? [index] : []));
}
export function migrateSubtitleProgress(progress: Progress, episode: string, old: StudySentence[], next: StudySentence[]) {
  const mapping = subtitleMapping(old, next);
  const prefix = `dictation-${episode}-`;
  const wordPrefix = `episode-${episode}-`;
  const affected = Object.entries(progress.ethanCards).filter(([id]) => id.startsWith(prefix) || id.startsWith(wordPrefix));
  const ethanCards = { ...progress.ethanCards };
  for (const [id] of affected) delete ethanCards[id];
  for (const [id, card] of affected) {
    const isSentence = id.startsWith(prefix);
    const rest = id.slice(isSentence ? prefix.length : wordPrefix.length);
    const match = /^(\d+)(?:-(.*))?$/.exec(rest);
    if (!match) { ethanCards[id] = card; continue; }
    let targets = mapping[Number(match[1])] ?? [];
    if (!isSentence && match[2]) {
      const term = match[2].replace(/-/g, "'");
      targets = targets.filter((index) => next[index].en.toLowerCase().includes(term));
    }
    if (!targets.length) { ethanCards[id] = card; continue; }
    for (const index of targets) {
      const key = isSentence ? prefix + index : wordPrefix + index + "-" + match[2];
      const existing = ethanCards[key];
      if (!Object.hasOwn(ethanCards, key) || (card?.due ?? 0) < (existing?.due ?? 0)) ethanCards[key] = card;
    }
  }
  return { ...progress, ethanCards };
}

export function ensureSubtitleLayout(episode: string, old: StudySentence[], next: StudySentence[]) {
  const key = `word-atlas:subtitle-layout:${episode}`;
  if (readStudyValue(key) === 2) return;
  if (old === next) {
    if (!saveStudyValue(key, 2)) throw new Error("无法保存字幕布局版本");
    return;
  }
  let results = loadSpellingResults(episode);
  let position = readStudyValue(studyKeys.position(episode));
  const progress = store.get().progress;
  let reviews = Object.fromEntries(Object.entries(progress.ethanCards).filter(([id]) => id.startsWith(`dictation-${episode}-`) || id.startsWith(`episode-${episode}-`)));
  const backup = `word-atlas:subtitle-layout-backup:${episode}`;
  const stored = readStudyValue(backup) as { results?: typeof results; position?: unknown; reviews?: typeof reviews } | null;
  if (stored?.results && stored.reviews) {
    results = stored.results; position = stored.position; reviews = stored.reviews;
  } else if (!saveStudyValue(backup, { results, position, reviews })) throw new Error("无法备份旧听写记录");
  const mapping = subtitleMapping(old, next);
  const converted: Partial<Record<number, SpellingResult>> = {};
  const rank: SpellingResult[] = ["independent", "corrected", "hint", "original"];
  next.forEach((_, index) => {
    const source = mapping.flatMap((targets, from) => targets.includes(index) ? [from] : []);
    // A partial completion of one source cue must not mark the whole cue complete.
    if (source.length && source.every((from) => results[from])) converted[index] = source.map((from) => results[from]!).sort((a, b) => rank.indexOf(b) - rank.indexOf(a))[0];
  });
  store.progress((progress) => {
    const other = Object.fromEntries(Object.entries(progress.ethanCards).filter(([id]) => !id.startsWith(`dictation-${episode}-`) && !id.startsWith(`episode-${episode}-`)));
    return migrateSubtitleProgress({ ...progress, ethanCards: { ...other, ...reviews } }, episode, old, next);
  });
  flush();
  if (store.get().saveError || !saveStudyValue(studyKeys.results(episode), converted) ||
      !saveStudyValue(studyKeys.position(episode), typeof position === "number" ? mapping[position]?.[0] ?? 0 : 0) ||
      !saveStudyValue(key, 2)) throw new Error("无法保存字幕布局迁移");
}
