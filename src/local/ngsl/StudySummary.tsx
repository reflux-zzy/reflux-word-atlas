import { studyTime, summarizeStudyStats, type StudyStats } from "./studyStatsModel";

export function StudySummary({ group, stats, total, onContinue, onClose, closeLabel = "返回本句词卡", reviewing = false, ended = false }: {
  group: string; stats: StudyStats; total: number; onContinue?: () => void; onClose: () => void;
  closeLabel?: string; reviewing?: boolean; ended?: boolean;
}) {
  const totals = summarizeStudyStats(stats);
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
    <p className="ngsl-count">统计本次打开后的练习；句子与句内单词位置去重，反复偷瞄同一个词只计一次。切到后台、看词卡和完成后暂停计时。</p>
    <div className="scene-listening-actions">
      {onContinue && <button className="btn btn-primary" type="button" onClick={onContinue}>继续下一段</button>}
      <button className="btn btn-ghost" type="button" onClick={onClose}>{closeLabel}</button>
    </div>
  </div>;
}
