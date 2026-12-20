import { useEffect, useState } from "react";
import { Cloud, RefreshCw } from "lucide-react";
import { disableProgressSync, enableProgressSync, startProgressSync, syncNow, useProgressSync } from "../features/progress-sync/progressSyncClient";

export function AutoProgressSync() {
  useEffect(startProgressSync, []);
  return null;
}
export function ProgressSyncSettings() {
  const state = useProgressSync();
  const [repository, setRepository] = useState(state.repository);
  useEffect(() => setRepository(state.repository), [state.repository]);
  return <section className="panel progress-sync-settings" aria-label="GitHub 进度同步">
    <h3 className="eyebrow"><Cloud size={16} aria-hidden="true" /> GitHub 进度同步</h3>
    <p className="muted">只同步当前浏览器的词光进度。启用后自动拉取、合并、上传并更新页面，不需要手动导出或导入。</p>
    {!state.enabled ? <>
      <label className="field"><b>私人进度仓库</b><input aria-label="私人进度仓库" value={repository} placeholder="用户名/仓库名"
        onChange={(event) => setRepository(event.target.value)} disabled={state.busy} /></label>
      <p className="ngsl-count">需登录 GitHub CLI 并配置 SSH。启用后会同步学习记录、设置及来源原句片段，不上传词典和音频。无法确认仓库为私有时停止同步。</p>
      <button type="button" className="btn btn-primary" disabled={!state.available || state.busy || !repository.trim()}
        onClick={() => void enableProgressSync(repository)}>启用并首次同步</button>
    </> : <>
      <p>{state.repository}{state.lastSync && <span className="ngsl-count"> · 上次同步 {new Date(state.lastSync).toLocaleString()}</span>}</p>
      <div className="data-actions">
        <button type="button" className="btn btn-ghost" disabled={state.busy} onClick={() => void syncNow()}><RefreshCw size={16} />立即同步</button>
        <button type="button" className="btn btn-ghost" disabled={state.busy} onClick={() => void disableProgressSync()}>关闭此浏览器同步</button>
      </div>
    </>}
    <p role={state.conflict ? "alert" : "status"} className={state.conflict ? "warn-text" : "ngsl-count"}>
      {state.busy ? "正在同步，请稍候…" : state.message}
    </p>
    {state.conflict && <p className="ngsl-count">自动同步已暂停。两份副本保留在本机恢复目录，当前学习不会丢失；处理冲突后再点立即同步。</p>}
    {state.enabled && <p className="ngsl-count">启动时同步；有修改时约每 5 分钟同步，完成一段或一轮学习时也会同步。离开超过 5 分钟后返回会检查更新。关页同步仅尽力执行，换电脑前建议点立即同步。两台电脑都需要安装同一新版并分别启用。</p>}
  </section>;
}
