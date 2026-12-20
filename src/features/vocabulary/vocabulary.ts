import { collect } from "./collectWords";
import { saveStudyValue, readStudyValue } from "../courses/studyStorage";
import { store } from "../../store/store";
export interface VocabularyItem {
  word: string; wordId?: string; course: string; index: number;
  sentence: string; start: number; end: number; reason: string; removed?: boolean;
}
export const vocabularyKey = (item: VocabularyItem) => `word-atlas:vocabulary:${encodeURIComponent(item.word.toLowerCase()).replaceAll("'", "%27")}:${item.course}:${item.index}`;
export function rememberVocabulary(item: VocabularyItem, onlyIfMissing = false, fallback = "") {
  if (!/^[a-z][a-z '\-’]{0,79}$/i.test(item.word) || !/^\d+$/.test(item.course)) return;
  if (onlyIfMissing && readStudyValue(vocabularyKey(item))) return;
  if (saveStudyValue(vocabularyKey(item), item) && !onlyIfMissing) return collect(item, fallback);
}
export function vocabularyItems(records = store.get().progress.studyRecords): VocabularyItem[] {
  return Object.entries(records ?? {}).flatMap(([key, record]) => {
    try { const [storage] = JSON.parse(key); return storage.startsWith("word-atlas:vocabulary:") && record.value && !(record.value as VocabularyItem).removed ? [record.value as VocabularyItem] : []; }
    catch { return []; }
  });
}
