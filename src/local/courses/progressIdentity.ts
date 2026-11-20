import type { StudySentence } from "../ngsl/sentenceStudy";
import {
  readStudyValue,
  saveStudyValue,
  studyKeys,
  loadSpellingResults,
  loadStudyPosition,
  type SpellingResult,
} from "../ngsl/studyStorage";
import { store, flush } from "../../store/store";
import type { CourseUnitIdentity } from "./model";
import { sentenceIndex } from "./identity";
export { sentenceIndex } from "./identity";

type UnitIdentity = CourseUnitIdentity;

/** Keep legacy numeric progress keys as aliases of stable unit IDs. Never reuse indices. */
export function bindSentenceIdentities(
  episode: string,
  sentences: StudySentence[],
): StudySentence[] {
  const key = `word-atlas:course-identities:${episode}`;
  const global = store.get().progress.courseUnits?.[episode];
  const raw = global ?? readStudyValue(key);
  const previous: UnitIdentity[] = Array.isArray(raw)
    ? raw.filter(
        (unit) =>
          unit &&
          typeof unit.id === "string" &&
          Array.isArray(unit.cueIds) &&
          unit.cueIds.every((id: unknown) => typeof id === "string") &&
          Number.isSafeInteger(unit.progressIndex) &&
          unit.progressIndex >= 0,
      )
    : [];
  const byId = new Map(previous.map((unit) => [unit.id, unit]));
  let nextIndex =
    Math.max(-1, ...previous.map((unit) => unit.progressIndex)) + 1;
  const updated = [...previous];
  const added: UnitIdentity[] = [];
  const bound = sentences.map((sentence, index) => {
    const id = sentence.id ?? `legacy-${index}`;
    let unit = byId.get(id);
    if (!unit) {
      unit = {
        id,
        cueIds: sentence.cueIds ?? [],
        progressIndex: previous.length ? nextIndex++ : index,
      };
      byId.set(id, unit);
      updated.push(unit);
      added.push(unit);
    }
    return { ...sentence, progressIndex: unit.progressIndex };
  });
  if (previous.length && added.length) {
    const results = loadSpellingResults(episode);
    const priority: SpellingResult[] = [
      "independent",
      "corrected",
      "hint",
      "original",
    ];
    const cards = { ...store.get().progress.ethanCards };
    let changed = false;
    for (const unit of added) {
      const related = previous.filter((old) =>
        old.cueIds.some((id) => unit.cueIds.includes(id)),
      );
      const completed = related.filter((old) => results[old.progressIndex]);
      const covered = new Set(completed.flatMap((old) => old.cueIds));
      if (unit.cueIds.length && unit.cueIds.every((id) => covered.has(id))) {
        results[unit.progressIndex] = completed
          .map((old) => results[old.progressIndex]!)
          .sort((a, b) => priority.indexOf(b) - priority.indexOf(a))[0];
      }
      for (const old of related) {
        const oldKey = `dictation-${episode}-${old.progressIndex}`;
        const key = `dictation-${episode}-${unit.progressIndex}`;
        if (
          Object.hasOwn(cards, oldKey) &&
          (!Object.hasOwn(cards, key) ||
            (cards[oldKey]?.due ?? 0) < (cards[key]?.due ?? 0))
        ) {
          cards[key] = cards[oldKey];
          changed = true;
        }
        const prefix = `episode-${episode}-${old.progressIndex}-`;
        const sentence = bound.find(
          (item) => item.progressIndex === unit.progressIndex,
        )!;
        for (const [oldWordKey, card] of Object.entries(cards)) {
          if (!oldWordKey.startsWith(prefix)) continue;
          const suffix = oldWordKey.slice(prefix.length);
          const words: string[] =
            sentence.en.toLowerCase().match(/[a-z]+(?:['’][a-z]+)*/g) ?? [];
          if (!words.includes(suffix.replace(/-/g, "'"))) continue;
          const wordKey = `episode-${episode}-${unit.progressIndex}-${suffix}`;
          if (
            !Object.hasOwn(cards, wordKey) ||
            (card?.due ?? 0) < (cards[wordKey]?.due ?? 0)
          ) {
            cards[wordKey] = card;
            changed = true;
          }
        }
      }
    }
    if (!saveStudyValue(studyKeys.results(episode), results))
      throw new Error("无法保存分组后的完成记录");
    if (changed)
      store.progress((progress) => ({ ...progress, ethanCards: cards }));
  }
  if (!global || updated.length !== previous.length) {
    store.progress((progress) => ({
      ...progress,
      courseUnits: { ...progress.courseUnits, [episode]: updated },
    }));
    flush();
    if (store.get().saveError)
      throw new Error("无法保存课程字幕身份，请检查本地存储空间");
  }
  if (!readStudyValue(`word-atlas:course-position:${episode}`)) {
    const index = loadStudyPosition(episode, bound.length);
    if (bound[index]?.id)
      saveStudyValue(`word-atlas:course-position:${episode}`, bound[index].id);
  }
  return bound;
}

export function loadCoursePosition(
  episode: string,
  sentences: StudySentence[],
) {
  const id = readStudyValue(`word-atlas:course-position:${episode}`);
  const index =
    typeof id === "string"
      ? sentences.findIndex((sentence) => sentence.id === id)
      : -1;
  if (index >= 0) return index;
  const saved =
    store.get().progress.courseUnits?.[episode] ??
    readStudyValue(`word-atlas:course-identities:${episode}`);
  const old = Array.isArray(saved)
    ? saved.find((unit) => unit.id === id)
    : undefined;
  const related =
    old &&
    sentences.findIndex((sentence) =>
      sentence.cueIds?.some((cueId) => old.cueIds.includes(cueId)),
    );
  return related !== undefined && related >= 0
    ? related
    : loadStudyPosition(episode, sentences.length);
}
export function saveCoursePosition(
  episode: string,
  sentences: StudySentence[],
  index: number,
) {
  saveStudyValue(studyKeys.position(episode), index);
  if (sentences[index]?.id)
    saveStudyValue(
      `word-atlas:course-position:${episode}`,
      sentences[index].id,
    );
}
export function loadCourseResults(episode: string, sentences: StudySentence[]) {
  const stored = loadSpellingResults(episode);
  return Object.fromEntries(
    sentences.flatMap((sentence, index) => {
      const result = stored[sentenceIndex(sentence, index)];
      return result ? [[index, result]] : [];
    }),
  ) as Partial<Record<number, SpellingResult>>;
}
export function saveCourseResults(
  episode: string,
  sentences: StudySentence[],
  results: Partial<Record<number, SpellingResult>>,
) {
  const stored = loadSpellingResults(episode);
  for (const [index, result] of Object.entries(results))
    if (result && sentences[Number(index)])
      stored[sentenceIndex(sentences[Number(index)], Number(index))] = result;
  return saveStudyValue(studyKeys.results(episode), stored);
}
