export const SENTENCE_REPLAY_LIMIT = 5;
import { store, dayKey } from "../../store/store";
import { readStudyValue, saveStudyValue } from "./studyStorage";
import { HISTORY_LIMIT, type SentenceHistory, type SentenceOutcome } from "../../store/studyRecords";
import type { SpellingIssues } from "../dictation/ethanSpelling";
export interface SentenceReviewState { history?: SentenceHistory; status: "active" | "mastered" | "removed"; days: string[]; lastDay: string; lastPassed: boolean }
export const sentenceStateKey = (id: string) => `word-atlas:sentence-review:${id}`;
export function sentenceState(id: string): SentenceReviewState {
  return readStudyValue(sentenceStateKey(id)) as SentenceReviewState ?? { status: "active", days: [], lastDay: "", lastPassed: false };
}
export function nextSentenceState(state: SentenceReviewState, passed: boolean, day: string): SentenceReviewState {
  if (state.status === "removed") return state;
  if (!passed) return { ...state, status: "active", days: [], lastDay: day, lastPassed: false };
  // Same-day repair clears the quick queue without earning another practice day.
  if (state.lastDay === day) return state.lastPassed ? state : { ...state, lastPassed: true };
  const days = [...state.days, day].slice(-3);
  return { ...state, status: days.length >= 3 ? "mastered" : "active", days, lastDay: day, lastPassed: true };
}
export function setSentenceState(id: string, status: SentenceReviewState["status"]) {
  if (!/^dictation-\d+-\d+$/.test(id)) return;
  saveStudyValue(sentenceStateKey(id), { ...sentenceState(id), status, days: [], lastDay: "", lastPassed: false });
}
// Intermediate errors reset scheduling immediately. Only a finished sentence adds a dot.
export function finishSentence(state: SentenceReviewState, passed: boolean, day: string, issues: SpellingIssues) {
  if (state.status === "removed") return state;
  const wrong = Object.values(issues).some(flags => flags.includes("wrong") || flags.includes("revised"));
  const outcome: SentenceOutcome = wrong ? "wrong" : passed ? "correct" : "help";
  const previous = state.history ?? { recent: [], mistakes: 0, streak: 0 };
  return {
    ...nextSentenceState(state, passed, day),
    history: {
      recent: [...previous.recent, outcome].slice(-HISTORY_LIMIT),
      mistakes: previous.mistakes + Number(wrong),
      streak: passed ? previous.streak + 1 : 0,
    },
  };
}

export function recordSentencePass(id: string, passed: boolean, completedIssues?: SpellingIssues) {
  if (!Object.keys(store.get().progress.ethanCards).some((key) => key === id || key.startsWith(id + "-"))) return;
  const before = sentenceState(id);
  const after = completedIssues ? finishSentence(before, passed, dayKey(), completedIssues) : nextSentenceState(before, passed, dayKey());
  if (after !== before) saveStudyValue(sentenceStateKey(id), after);
}

export const roundKey = (episode: string) => "word-atlas:quick-round:" + episode;
export const resultKey = (id: string) => "word-atlas:quick-result:" + id;
export function quickRoundNumber(episode: string) {
  const number = readStudyValue(roundKey(episode));
  return typeof number === "number" && Number.isSafeInteger(number) && number >= 2 ? number : 1;
}

// One bounded record per sentence. A new round makes older results irrelevant.
export const quickResult = (number: number, passed: boolean) => number * 2 + Number(passed);

export function quickQueue(ids: string[], read = sentenceState, number = 1, result = readStudyValue) {
  const eligible: string[] = [];
  const retry: string[] = [], fresh: string[] = [];
  for (const id of new Set(ids)) {
    const state = read(id);
    if (state.status === "removed") continue;
    eligible.push(id);
    if (number > 1) {
      const value = result(resultKey(id));
      if (value !== quickResult(number, true)) {
        (value === quickResult(number, false) ? retry : fresh).push(id);
      }
      continue;
    }
    if (state.status !== "active" || state.lastPassed) continue;
    (state.lastDay ? retry : fresh).push(id);
  }
  return { eligible, retry, fresh, order: [...retry, ...fresh] };
}
