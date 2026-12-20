import { localDictionary } from "../dictionary/dictionary";
import { personalId } from "../../store/wordRegistry";
import { store, type Progress } from "../../store/store";
import type { VocabularyItem } from "./vocabulary";
import { wordStatus } from "../../store/wordStatus";

export async function definition(term: string) {
  try {
    const entry = await localDictionary.lookup(term, AbortSignal.timeout(5000));
    return (
      entry?.senses.flatMap((s) => s.translations).find(Boolean) ||
      entry?.senses.flatMap((s) => s.definitions).find(Boolean) ||
      ""
    );
  } catch {
    return "";
  }
}
export function enroll(p: Progress, item: VocabularyItem, meaning: string): Progress {
  if (item.wordId)
    return wordStatus(p, item.wordId) || p.dailyWordQueue.includes(item.wordId)
      ? p
      : { ...p, dailyWordQueue: [...p.dailyWordQueue, item.wordId] };
  const id = personalId(item.word);
  if (wordStatus(p,id) || p.personal?.[id] || !meaning.trim()) return p;
  return { ...p, personal: { ...p.personal, [id]: { term: item.word, meaning: meaning.trim(), sentence: item.sentence } } };
}
export function reliable(item: VocabularyItem) {
  return item.reason === "manual" || (["wrong", "peek"].includes(item.reason) && /^[a-z]{3,}$/.test(item.word));
}
export async function collect(item: VocabularyItem, fallback = "") {
  const initial = store.get().progress;
  const id = personalId(item.word);
  if (wordStatus(initial,id) || item.removed || item.wordId || initial.personal?.[id] || !reliable(item)) return;
  const meaning = (await definition(item.word)) || fallback.trim();
  if (!meaning) return;
  store.progress((p) =>
    p.datasetId === initial.datasetId &&
    Object.values(p.studyRecords ?? {}).some((r) => {
      const value = r.value as VocabularyItem | null;
      return value?.word === item.word && value.course === item.course && value.index === item.index && !value.removed;
    })
      ? enroll(p, item, meaning)
      : p,
  );
}

export function personalReviewMessage(p: Progress, term: string, saved: boolean) {
  const id = personalId(term);
  const entry = p.personal?.[id];
  const prefix = term + " 已加入课程复习";
  if (wordStatus(p,id)) return prefix + "，已标记认识，每日计划保持不变";
  if (entry?.paused) return prefix + "，个人词库中已暂停学习";
  if (entry) return prefix + "，已收录到个人词库，按每日计划复习";
  if (!saved) return prefix + "，未能保存到个人词库";
  return prefix + "，请在个人词库的待确认列表补充释义";
}
