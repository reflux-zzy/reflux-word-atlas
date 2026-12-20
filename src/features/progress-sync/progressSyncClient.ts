import { useSyncExternalStore } from "react";
import { exportBackup, store } from "../../store/store";
import { MergeConflict, mergeProgressBackups, parseProgressBackup, type ProgressBackup } from "../../store/mergeBackup";

const CONFIG_KEY = "word-atlas:github-sync";
interface Config { token: string; repository: string }
interface SyncState { available: boolean; enabled: boolean; busy: boolean; repository: string; lastSync?: string; message: string; conflict: boolean }
let state: SyncState = { available: false, enabled: false, busy: false, repository: "", message: "正在检查本机同步服务…", conflict: false };
const listeners = new Set<() => void>();
const publish = (patch: Partial<SyncState>) => { state = { ...state, ...patch }; listeners.forEach((listener) => listener()); };
export const useProgressSync = () => useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; }, () => state);
let config: Config | undefined;
let quietTimer: ReturnType<typeof setTimeout> | undefined;
let scheduledAt = 0;
let pullRequested = false;
const AUTO_INTERVAL = 5 * 60 * 1000;
let applying = false;
let running: Promise<void> | undefined;
let cooldownUntil = 0;
let stopped = false;
let generation = 0;
const fingerprint = (backup: ProgressBackup) => JSON.stringify({ progress: { ...backup.progress, pausedDaily: undefined, pausedReading: undefined, session: null }, settings: { ...backup.settings, onboarded: true } });
let lastUploaded = "";

async function api<T>(action: string, body?: unknown, token = config?.token): Promise<T> {
  const response = await fetch(import.meta.env.BASE_URL + "local/progress-sync/" + action, {
    method: body === undefined ? "GET" : "POST", cache: "no-store",
    headers: { ...(body === undefined ? {} : { "Content-Type": "application/json" }), ...(token ? { "X-Word-Atlas-Sync": token } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(120000),
  });
  if (!response.headers.get("content-type")?.includes("application/json")) throw new Error("本机同步服务尚未加载，请重新启动词光后重试。");
  const value = await response.json().catch(() => ({ error: "本机同步服务不可用，请重新启动词光。" }));
  if (!response.ok) throw Object.assign(new Error(value.error ?? "同步失败"), { conflict: response.status === 409, status: response.status });
  return value;
}
function remember(next: Config | undefined) {
  if (next) localStorage.setItem(CONFIG_KEY, JSON.stringify(next)); else localStorage.removeItem(CONFIG_KEY);
  config = next;
}
function queue(delay = AUTO_INTERVAL, pull = false) {
  if (!config || stopped || applying || state.conflict) return;
  pullRequested ||= pull;
  const due = Math.max(Date.now() + delay, cooldownUntil);
  // Keep the first deadline even while the user continues learning.
  if (quietTimer && scheduledAt <= due) return;
  clearTimeout(quietTimer);
  scheduledAt = due;
  quietTimer = setTimeout(() => {
    quietTimer = undefined;
    void syncNow(false);
  }, Math.max(0, due - Date.now()));
}

/** Shared by course segment and daily learning summaries. */
export function syncLearningMilestone() { queue(0); }

async function performSync(manual: boolean) {
  if (!config || stopped || (!manual && state.conflict)) return;
  if (!manual && Date.now() < cooldownUntil) { queue(cooldownUntil - Date.now()); return; }
  if (!manual && !pullRequested && fingerprint(parseProgressBackup(exportBackup())) === lastUploaded) return;
  pullRequested = false;
  clearTimeout(quietTimer); quietTimer = undefined;
  const currentConfig = config;
  if (store.get().progress.datasetId !== "word-atlas-open") { publish({ message: "私人词库不上传；切回开放图鉴后继续同步。" }); return; }
  publish({ busy: true, message: "正在拉取、合并学习进度…", conflict: false });
  try {
    const sent = parseProgressBackup(exportBackup());
    const result = await api<{ receipt: string; backup: ProgressBackup; commit: string; uploaded: boolean }>("sync", { backup: sent }, currentConfig.token);
    if (stopped || config?.token !== currentConfig.token) return;
    const received = parseProgressBackup(JSON.stringify(result.backup));
    const latest = parseProgressBackup(exportBackup());
    // Reconcile edits made while the network request was in flight.
    const reconciled = mergeProgressBackups(latest, received, sent);
    applying = true;
    try { store.applySynced(reconciled.progress, reconciled.settings); }
    finally { applying = false; }
    const acknowledged = await api<{ lastSync: string }>("ack", { receipt: result.receipt }, currentConfig.token);
    lastUploaded = fingerprint(received);
    // Anonymous repository privacy checks have a rate limit; idle saves coalesce.
    cooldownUntil = Date.now() + 75000;
    publish({ lastSync: acknowledged.lastSync, message: "已同步", conflict: false });
    if (fingerprint(parseProgressBackup(exportBackup())) !== lastUploaded) queue();
  } catch (error) {
    const conflict = !!(error as { conflict?: boolean }).conflict || error instanceof MergeConflict;
    pullRequested = true;
    cooldownUntil = Date.now() + AUTO_INTERVAL;
    if (!conflict) queue();
    publish({ message: error instanceof Error ? error.message : "同步失败，当前进度已保留。", conflict });
  } finally { publish({ busy: false }); }
}
export function syncNow(manual = true): Promise<void> {
  if (running) return running;
  const execute = async () => {
    if (navigator.locks) await navigator.locks.request("word-atlas-github-sync", { ifAvailable: true }, async (lock) => { if (lock) await performSync(manual); });
    else await performSync(manual);
  };
  running = execute().finally(() => { running = undefined; });
  return running;
}
export async function enableProgressSync(repository: string) {
  publish({ busy: true, message: "正在启用当前浏览器的同步…", conflict: false });
  try {
    const authorized = await api<Config>("enable", { repository: repository.trim(), consent: true }, undefined);
    remember(authorized); cooldownUntil = 0;
    publish({ enabled: true, repository: authorized.repository, busy: false });
    await syncNow();
  } catch (error) { publish({ busy: false, message: error instanceof Error ? error.message : "启用失败。" }); }
}
export async function disableProgressSync() {
  if (!config) return true;
  if (running) return false;
  publish({ busy: true });
  try {
    await api("disable", {}); remember(undefined); clearTimeout(quietTimer); quietTimer = undefined; pullRequested = false;
    publish({ enabled: false, busy: false, message: "已关闭当前浏览器的自动同步。", conflict: false });
    return true;
  } catch (error) { publish({ busy: false, message: error instanceof Error ? error.message : "关闭失败。" }); return false; }
}

/** Mount once after the dataset has loaded; independent of which page is open. */
export function startProgressSync() {
  stopped = false;
  const ownGeneration = ++generation;
  try {
    const saved = JSON.parse(localStorage.getItem(CONFIG_KEY) ?? "null");
    config = saved && typeof saved.repository === "string" && /^[a-f0-9]{64}$/.test(saved.token) ? saved : undefined;
  } catch { config = undefined; }
  void api<{ available: boolean; enabled: boolean; repository?: string; lastSync?: string; defaultRepository: string }>("status").then((status) => {
    if (stopped || generation !== ownGeneration) return;
    publish({ available: true, enabled: status.enabled, repository: status.repository ?? status.defaultRepository,
      lastSync: status.lastSync, message: status.enabled ? "等待同步…" : "未启用自动同步" });
    if (status.enabled) queue(0, true);
  }).catch((error) => {
    if (stopped || generation !== ownGeneration) return;
    const expired = config && [400, 401].includes(error.status);
    if (expired) remember(undefined);
    publish({ available: !!expired, enabled: false, message: error.message });
  });
  const unsubscribe = store.subscribe(() => { if (!applying) queue(); });
  const retry = () => queue(0, true);
  let hiddenAt: number | undefined = document.hidden ? Date.now() : undefined;
  const visibility = () => {
    if (document.hidden) {
      hiddenAt ??= Date.now();
      queue(0); // Best effort; page closure cannot guarantee delivery.
    } else {
      if (hiddenAt !== undefined && Date.now() - hiddenAt >= AUTO_INTERVAL) retry();
      hiddenAt = undefined;
    }
  };
  const changedConfig = (event: StorageEvent) => {
    if (event.key !== CONFIG_KEY) return;
    try {
      const value = JSON.parse(event.newValue ?? "null");
      config = value && /^[a-f0-9]{64}$/.test(value.token) ? value : undefined;
      publish({ enabled: !!config, repository: config?.repository ?? state.repository, conflict: false });
      if (config) queue(0, true); else { clearTimeout(quietTimer); quietTimer = undefined; }
    } catch { /* Ignore malformed changes from other tabs. */ }
  };
  window.addEventListener("online", retry);
  window.addEventListener("storage", changedConfig);
  document.addEventListener("visibilitychange", visibility);
  return () => { stopped = true; clearTimeout(quietTimer); quietTimer = undefined; unsubscribe();
    window.removeEventListener("online", retry); window.removeEventListener("storage", changedConfig);
    document.removeEventListener("visibilitychange", visibility); };
}
