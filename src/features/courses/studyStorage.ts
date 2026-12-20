import { store } from "../../store/store";
import { readSharedStudyValue, writeStudyRecords } from "../../store/studyRecords";

export const studyKeys = {
  known: "word-atlas:ethan-known-senses",
  episode: "word-atlas:ethan-episode",
  position: (episode: string) => `word-atlas:ethan-sentence:${episode}`,
  results: (episode: string) => `word-atlas:ethan-spelling:${episode}`,
  readingSize: "word-atlas:reading-size",
  readingMarks: "word-atlas:reading-marks",
};

export const READING_FONT = { min: 18, max: 32, step: 2, default: 22 } as const;

export function loadReadingPreferences() {
  const size = readStudyValue(studyKeys.readingSize);
  return {
    fontSize: typeof size === "number" && Number.isFinite(size)
      ? Math.min(READING_FONT.max, Math.max(READING_FONT.min, size)) : READING_FONT.default,
    showMarks: readStudyValue(studyKeys.readingMarks) !== false,
  };
}

export type SpellingResult = "independent" | "hint" | "original" | "corrected";

export function readStudyValue(key: string): unknown {
  let fallback: unknown = null;
  try { fallback = JSON.parse(localStorage.getItem(key) ?? "null"); } catch { /* Use synchronized value if available. */ }
  return readSharedStudyValue(store.get().progress, key, fallback);
}

export function saveStudyValue(key: string, value: unknown): boolean {
  const previous = readStudyValue(key);
  try { localStorage.setItem(key, JSON.stringify(value)); }
  catch { return false; }
  const current = store.get().progress;
  const next = writeStudyRecords(current, key, value, previous);
  if (next !== current) store.progress(() => next);
  return true;
}

export function loadKnownWords(): Set<string> {
  const value = readStudyValue(studyKeys.known);
  return new Set(Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : []);
}

export function loadStudyPosition(episode: string, length: number): number {
  const value = readStudyValue(studyKeys.position(episode));
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value < length ? value : 0;
}

export function loadSpellingResults(episode: string): Partial<Record<number, SpellingResult>> {
  const value = readStudyValue(studyKeys.results(episode));
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(([key, result]) =>
    /^\d+$/.test(key) && ["independent", "hint", "original", "corrected"].includes(String(result))));
}
