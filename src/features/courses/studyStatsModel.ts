import type { SpellingIssue, SpellingIssues } from "../dictation/ethanSpelling";

export interface StudyStats {
  seconds: number;
  completed: Record<number, { independent: boolean; words: number }>;
  flags: Record<string, SpellingIssue[]>;
  replays: number;
}
export const emptyStudyStats = (): StudyStats => ({ seconds: 0, completed: {}, flags: {}, replays: 0 });
export const studyTime = (seconds: number) => `${Math.floor(seconds / 60).toString().padStart(2, "0")}:${Math.floor(seconds % 60).toString().padStart(2, "0")}`;

export function recordIssues(stats: StudyStats, sentence: number, issues: SpellingIssues): StudyStats {
  const flags = { ...stats.flags };
  for (const [slot, values] of Object.entries(issues)) {
    const key = `${sentence}:${slot}`;
    flags[key] = [...new Set([...(flags[key] ?? []), ...values])];
  }
  return { ...stats, flags };
}

/** Counts unique sentence slots, not the number of times a hint was requested. */
export function summarizeStudyStats(stats: StudyStats) {
  const completed = Object.values(stats.completed);
  const count = (flag: SpellingIssue) =>
    Object.values(stats.flags).filter((flags) => flags.includes(flag)).length;
  return {
    completed: completed.length,
    independent: completed.filter((item) => item.independent).length,
    words: completed.reduce((sum, item) => sum + item.words, 0),
    peeked: count("peek"),
    lookedUp: count("lookup"),
    mistaken: count("wrong"),
    revised: count("revised"),
  };
}

export function cumulativeStudyStats(groups: readonly StudyStats[]): StudyStats {
  return groups.reduce((total, item) => ({ seconds: total.seconds + item.seconds, replays: total.replays + item.replays, completed: { ...total.completed, ...item.completed }, flags: { ...total.flags, ...item.flags } }), emptyStudyStats());
}
