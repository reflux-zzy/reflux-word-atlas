import type { Progress } from "./store";
import { compareStamps, newStamp, validStamp, type Stamp } from "./progressSync";

export type SentenceOutcome = "correct" | "wrong" | "help";
export interface SentenceHistory { recent: SentenceOutcome[]; mistakes: number; streak: number }
export const HISTORY_LIMIT = 8;
function validHistory(value: unknown) {
  if (!value || typeof value !== "object") return false;
  const h = value as SentenceHistory;
  return Array.isArray(h.recent) && h.recent.length <= HISTORY_LIMIT &&
    h.recent.every(x => x === "correct" || x === "wrong" || x === "help") &&
    Number.isSafeInteger(h.mistakes) && h.mistakes >= 0 &&
    Number.isSafeInteger(h.streak) && h.streak >= 0 &&
    Object.keys(h).every(k => ["recent", "mistakes", "streak"].includes(k));
}

export interface StudyRecord extends Stamp { value: unknown }
export type StudyRecords = Record<string, StudyRecord>;
const resultKey = (key: string) => /^word-atlas:ethan-spelling:\d+$/.test(key);
export const sharedStudyKey = (key: string) => /^word-atlas:(?:quick-round:\d+|quick-result:dictation-\d+-\d+|course-preview:\d+:\d+|ethan-known-senses|ethan-episode|reading-size|reading-marks|library-track:[a-zA-Z0-9_-]+|ethan-sentence:\d+|course-position:\d+|ethan-spelling:\d+|subtitle-layout:\d+|sentence-review:dictation-\d+-\d+|vocabulary:[a-z0-9%\-]+:\d+:\d+)$/.test(key);
const recordKey = (key: string, field: string | null) => JSON.stringify([key, field]);
const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
function validValue(key: string, field: unknown, value: unknown) {
  if (resultKey(key)) return typeof field === "string" && /^\d+$/.test(field) && [null, "independent", "hint", "original", "corrected"].includes(value as string | null);
  if (field !== null) return false;
  if (key.includes(":sentence-review:")) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return false;
    const v = value as Record<string, unknown>;
    return ["active", "mastered", "removed"].includes(v.status as string) && Array.isArray(v.days) && v.days.length <= 3 && v.days.every((d) => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d)) && typeof v.lastDay === "string" && (v.lastDay === "" || /^\d{4}-\d{2}-\d{2}$/.test(v.lastDay)) && typeof v.lastPassed === "boolean" && (v.history === undefined || validHistory(v.history)) && Object.keys(v).every((k) => ["status","days","lastDay","lastPassed","history"].includes(k));
  }
  if (key.includes(":vocabulary:")) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return false;
    const v = value as Record<string, unknown>;
    return typeof v.word === "string" && /^[a-z][a-z '\-’]{0,79}$/i.test(v.word) && typeof v.course === "string" && /^\d+$/.test(v.course) &&
      typeof v.index === "number" && Number.isSafeInteger(v.index) && v.index >= 0 && typeof v.sentence === "string" && v.sentence.length <= 20000 &&
      typeof v.start === "number" && Number.isFinite(v.start) && v.start >= 0 && typeof v.end === "number" && Number.isFinite(v.end) && v.end >= v.start &&
      typeof v.reason === "string" && v.reason.length <= 80 && (v.wordId === undefined || typeof v.wordId === "string" && v.wordId.length <= 200) &&
      (v.removed === undefined || typeof v.removed === "boolean") && Object.keys(v).every((k) => ["word","course","index","sentence","start","end","reason","wordId","removed"].includes(k));
  }
  if (key.endsWith("reading-marks")) return typeof value === "boolean";
  if (key.endsWith("ethan-known-senses")) return Array.isArray(value) && value.length <= 20000 && value.every((id) => typeof id === "string" && id.length <= 2000);
  if (key.includes(":course-position:") || key.includes(":course-preview:")) return typeof value === "string" && value.length > 0 && value.length <= 2000;
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}
export function validStudyRecord(key: string, value: unknown): value is StudyRecord {
  try {
    const tuple = JSON.parse(key);
    if (!Array.isArray(tuple) || tuple.length !== 2 || typeof tuple[0] !== "string") return false;
    const [storageKey, field] = tuple;
    return sharedStudyKey(storageKey) && validStamp(value) && validValue(storageKey, field, (value as StudyRecord).value);
  } catch { return false; }
}
export function writeStudyRecords(progress: Progress, key: string, value: unknown, previous: unknown, legacy = false): Progress {
  if (!sharedStudyKey(key)) return progress;
  const fields = resultKey(key) ? new Set([...Object.keys((previous ?? {}) as object), ...Object.keys((value ?? {}) as object)]) : new Set([""]);
  let records = progress.studyRecords;
  for (const field of fields) {
    const id = recordKey(key, resultKey(key) ? field : null);
    const next = resultKey(key) ? (value as Record<string, unknown>)?.[field] ?? null : value;
    const oldValue = resultKey(key) ? (previous as Record<string, unknown>)?.[field] ?? null : previous;
    if (!validValue(key, resultKey(key) ? field : null, next)) continue;
    const old = records?.[id];
    if (legacy && old) continue;
    if (old && equal(old.value, next)) continue;
    if (records === progress.studyRecords) records = { ...records };
    const stamp = legacy || (!old && equal(oldValue, next)) ? { at: 0, id: `legacy:${id}` } : newStamp();
    records![id] = { ...stamp, value: next };
  }
  return records === progress.studyRecords ? progress : { ...progress, studyRecords: records };
}
export function readSharedStudyValue(progress: Progress, key: string, fallback: unknown): unknown {
  if (!sharedStudyKey(key)) return fallback;
  if (!resultKey(key)) return progress.studyRecords?.[recordKey(key, null)]?.value ?? fallback;
  const result = { ...(fallback && typeof fallback === "object" && !Array.isArray(fallback) ? fallback : {}) } as Record<string, unknown>;
  for (const [id, entry] of Object.entries(progress.studyRecords ?? {})) {
    const [storageKey, field] = JSON.parse(id);
    if (storageKey !== key) continue;
    if (entry.value === null) delete result[field]; else result[field] = entry.value;
  }
  return result;
}
export function captureStudyRecords(progress: Progress, storage: Storage): Progress {
  let next = progress;
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key || !sharedStudyKey(key)) continue;
    try { const value = JSON.parse(storage.getItem(key) ?? "null"); next = writeStudyRecords(next, key, value, value, true); }
    catch { /* Invalid legacy preferences do not become sync data. */ }
  }
  return next;
}
export function mergeStudyRecords(left: StudyRecords = {}, right: StudyRecords = {}, baseline: StudyRecords = {}): StudyRecords {
  const merged: StudyRecords = {};
  for (const key of [...new Set([...Object.keys(left), ...Object.keys(right)])].sort()) {
    const a = left[key], b = right[key];
    if (!a || !b) { merged[key] = a ?? b; continue; }
    if (a.at === 0 && b.at === 0 && !equal(a.value, b.value)) {
      if (equal(a.value, baseline[key]?.value)) { merged[key] = b; continue; }
      if (equal(b.value, baseline[key]?.value)) { merged[key] = a; continue; }
      throw new Error(`学习记录 ${key} 的旧值不同且没有操作时间。`);
    }
    if (compareStamps(a, b) === 0 && !equal(a.value, b.value)) throw new Error(`学习记录 ${key} 的操作标识相同但内容不同。`);
    merged[key] = compareStamps(a, b) > 0 ? a : b;
  }
  return merged;
}
