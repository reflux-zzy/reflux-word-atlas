import type { ComponentProps } from "react";
import { LocalDictionary } from "../dictionary/LocalDictionary";
import { rememberVocabulary, vocabularyKey, type VocabularyItem } from "../vocabulary/vocabulary";
import { store, useStore, type Progress } from "../../store/store";
import { readSharedStudyValue } from "../../store/studyRecords";
import { setWordStatus } from "../../store/wordStatus";

type Props = Omit<ComponentProps<typeof LocalDictionary>, "saved" | "onSaveWord"> & {
  source?: Omit<VocabularyItem, "word" | "reason"> & { word?: string };
};

export function CourseDictionary({ source, ...props }: Props) {
  const item = source && { ...source, word: source.word ?? props.word, reason: "manual" };
  const key = item && vocabularyKey(item);
  const saved = (progress: Progress) => {
    const row = key ? readSharedStudyValue(progress, key, null) as VocabularyItem | null : null;
    return !!row && !row.removed;
  };
  const added = useStore(s => saved(s.progress));
  return <LocalDictionary {...props} saved={added} onSaveWord={item ? () => {
    if (saved(store.get().progress)) return true;
    void rememberVocabulary(item);
    if (!saved(store.get().progress)) return false;
    const id = item.wordId;
    if (id) store.progress(p => setWordStatus(p, id, "学习中"));
    return true;
  } : undefined} />;
}
