import { syncLearningMilestone } from "../progress-sync/progressSyncClient";
import { useEffect, useRef } from "react";
import { studyTime, summarizeStudyStats, type StudyStats } from "./studyStatsModel";

export function StudySummary({ group, stats, total, cumulative, cumulativeTotal, onContinue, onClose, closeLabel = "返回本句词卡", reviewing = false, ended = false }: {
  group: string; stats: StudyStats; total: number; cumulative?: StudyStats; cumulativeTotal?: number; onContinue?: () => void; onClose: () => void;
  closeLabel?: string; reviewing?: boolean; ended?: boolean;
}) {
  const primary = useRef<HTMLButtonElement>(null);
  const action = useRef(onContinue ?? onClose);
  action.current = onContinue ?? onClose;
  useEffect(() => {
    syncLearningMilestone();
    primary.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Enter" || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey || event.isComposing ||
          document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      const target = event.target;
      if (target instanceof HTMLElement && target.closest('input:not([readonly]), textarea, select, [contenteditable="true"]')) return;
      if (event.repeat) { event.preventDefault(); return; }
      if (target instanceof HTMLElement && target.closest('.ethan-study-summary button')) return;
      event.preventDefault(); event.stopImmediatePropagation(); action.current();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);
  const totals = summarizeStudyStats(stats);
  const accumulated = cumulative && summarizeStudyStats(cumulative);
  return <div className="ethan-study-summary" role="region" aria-label="本段学习成果">
    <div className="ethan-summary-star" aria-hidden="true">✦</div>
    <p className="eyebrow">每一句，都在积累</p>
    <h2>{group} · {reviewing ? ended ? "本轮结束" : "进行中" : totals.completed === total ? "整段完成" : "本次成果"}</h2>
    <p>你把听到的英语，变成了自己拼出的句子。</p>
    <dl className="ethan-summary-metrics">
      {[["专注用时", studyTime(stats.seconds)], [reviewing ? "完成复习" : "完成句数", `${totals.completed} / ${total}`],
        [reviewing ? "独立完成 / 想起来" : "独立拼完", `${totals.independent} ${reviewing ? "项" : "句"}`],
        ["拼写词数", `${totals.words} 个`],
        ["偷瞄单词", `${totals.peeked} 个`], ["查词单词", `${totals.lookedUp} 个`],
        ["拼错过的词", `${totals.mistaken} 个`], ["主动重听", `${stats.replays} 次`]]
        .concat(totals.revised ? [["多次删改", `${totals.revised} 个`]] : [])
        .map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
    </dl>
    {cumulative && accumulated && <div className="panel"><h3>本次累计</h3><p>专注 {studyTime(cumulative.seconds)} · 完成 {accumulated.completed} / {cumulativeTotal ?? total} · 独立通过 {accumulated.independent} · 偷瞄 {accumulated.peeked} · 查词 {accumulated.lookedUp} · 拼错 {accumulated.mistaken} · 重听 {cumulative.replays}</p></div>}
    <p className="ngsl-count">统计本次打开后的练习；句子与句内单词位置去重，反复偷瞄同一个词只计一次。切到后台、看词卡和完成后暂停计时。</p>
    <div className="scene-listening-actions">
      {onContinue && <button className="btn btn-primary" type="button" ref={primary} onClick={onContinue}>继续下一段 <kbd>Enter</kbd></button>}
      <button className="btn btn-ghost" type="button" ref={onContinue ? undefined : primary} onClick={onClose}>{closeLabel}{!onContinue && <> <kbd>Enter</kbd></>}</button>
    </div>
  </div>;
}
