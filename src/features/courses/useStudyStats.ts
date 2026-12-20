import { useEffect, useState } from "react";
import { emptyStudyStats, cumulativeStudyStats, type StudyStats } from "./studyStatsModel";

export function useStudyStats(group: string, running: boolean) {
  const [groups, setGroups] = useState<Record<string, StudyStats>>({});
  const update = (fn: (stats: StudyStats) => StudyStats) =>
    setGroups((current) => ({ ...current, [group]: fn(current[group] ?? emptyStudyStats()) }));
  useEffect(() => {
    if (!running) return;
    let last = performance.now();
    const tick = () => {
      const now = performance.now();
      const seconds = (now - last) / 1000;
      last = now;
      if (document.visibilityState !== "visible" || document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      setGroups((current) => {
        const stats = current[group] ?? emptyStudyStats();
        return { ...current, [group]: { ...stats, seconds: stats.seconds + seconds } };
      });
    };
    const visibility = () => { last = performance.now(); };
    const timer = window.setInterval(tick, 1000);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      tick();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [group, running]);
  const totalStats = cumulativeStudyStats(Object.values(groups));
  return { stats: groups[group] ?? emptyStudyStats(), totalStats, update, reset: () => setGroups({}) };
}
