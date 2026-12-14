export const SENTENCE_REPLAY_LIMIT = 5;
import { store, dayKey } from "../../store/store";
import { readStudyValue, saveStudyValue } from "../ngsl/studyStorage";
export interface SentenceReviewState { status: "active" | "mastered" | "removed"; days: string[]; lastDay: string; lastPassed: boolean }
export const sentenceStateKey = (id: string) => `word-atlas:sentence-review:${id}`;
export function sentenceState(id: string): SentenceReviewState {
  return readStudyValue(sentenceStateKey(id)) as SentenceReviewState ?? { status: "active", days: [], lastDay: "", lastPassed: false };
}
export function nextSentenceState(state: SentenceReviewState, passed: boolean, day: string): SentenceReviewState {
  if (state.status === "removed") return state;
  if (!passed) return { status: "active", days: [], lastDay: day, lastPassed: false };
  // Same-day repair clears the quick queue without earning another practice day.
  if (state.lastDay === day) return state.lastPassed ? state : { ...state, lastPassed: true };
  const days = [...state.days, day].slice(-3);
  return { status: days.length >= 3 ? "mastered" : "active", days, lastDay: day, lastPassed: true };
}
export function setSentenceState(id: string, status: SentenceReviewState["status"]) {
  if (!/^dictation-\d+-\d+$/.test(id)) return;
  saveStudyValue(sentenceStateKey(id), { status, days: [], lastDay: "", lastPassed: false });
}
export function recordSentencePass(id: string, passed: boolean) {
  if (!Object.keys(store.get().progress.ethanCards).some((key) => key === id || key.startsWith(id + "-"))) return;
  const before = sentenceState(id), after = nextSentenceState(before, passed, dayKey());
  if (after !== before) saveStudyValue(sentenceStateKey(id), after);
}

export function quickQueue(ids: string[], read = sentenceState) {
  const retry: string[] = [], fresh: string[] = [];
  for (const id of new Set(ids)) {
    const state = read(id);
    if (state.status !== "active" || state.lastPassed) continue;
    (state.lastDay ? retry : fresh).push(id);
  }
  return { retry, fresh, order: [...retry, ...fresh] };
}
