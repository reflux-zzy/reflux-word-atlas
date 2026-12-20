import { setContextKnown } from "../../store/wordStatus";
import { studyKeys, readStudyValue, saveStudyValue } from "../courses/studyStorage";
import type { WordRef } from "../../atlas/types";
import { flush, store } from "../../store/store";
import { passages } from "../courses/ethanVocabulary";

const KEY = studyKeys.known;

export function resolveLegacyKnown(ids: string[], atlasId: string, words: readonly WordRef[]) {
  const byWord = new Map(words.map((word) => [word.word.toLowerCase(), word.id]));
  const valid = new Set(words.map((word) => word.id));
  const vocabulary = new Map(passages.flatMap((passage) => passage.vocabulary)
    .map((term) => [term.id, (term.headword ?? term.text).toLowerCase()]));
  const prefix = `atlas:${atlasId}:`;
  const resolved = new Set<string>();
  const remaining: string[] = [];
  for (const id of ids) {
    const wordId = id.startsWith(prefix) ? id.slice(prefix.length)
      : byWord.get(id.startsWith("text:") ? id.slice(5) : vocabulary.get(id) ?? "");
    if (wordId && valid.has(wordId)) resolved.add(wordId);
    else remaining.push(id);
  }
  return { resolved: [...resolved], remaining };
}

/** Move resolved legacy flags into the shared progress before removing their old copies. */
export function migrateLegacyKnown(atlasId: string, words: readonly WordRef[]) {
  try {
    const raw: unknown = readStudyValue(KEY);
    if (!Array.isArray(raw)) return;
    const ids = raw.filter((id): id is string => typeof id === "string");
    const { resolved, remaining } = resolveLegacyKnown(ids, atlasId, words);
    if (!resolved.length) return;
    store.progress((progress) => setContextKnown(progress, resolved, true));
    flush();
    // Failed writes retain the original flags so migration can safely retry.
    if (!store.get().saveError) saveStudyValue(KEY, remaining);
  } catch { /* Keep the original records if storage is unavailable. */ }
}
