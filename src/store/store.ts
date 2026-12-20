import { useSyncExternalStore } from "react";
import type { Accent } from "../atlas/types";
import type { CardState, Grade } from "./srs";
import type { CourseUnitIdentity } from "../features/courses/model";
import type { PreviewAudioClip, PreviewWord } from "../features/reading/readingPreview";
import { trackProgressChange, trackSettingsChange, validReviewJournal, validSync, type ProgressSync } from "./progressSync";
import { captureStudyRecords, sharedStudyKey, validStudyRecord, type StudyRecords } from "./studyRecords";

export type QuizKind = "meaning" | "picture" | "listen" | "spell";
export type Step = { id: string; kind: "intro" } | { id: string; kind: "reading-card"; assess?: boolean; word: PreviewWord; audio?: PreviewAudioClip } | { id: string; kind: QuizKind; retry?: boolean; options?: string[] };

export interface ActiveSession {
  id: string;
  started: number;
  steps: Step[];
  index: number;
  /** Last step reached before revisiting a previous step. */
  draft?: { revisited?: boolean; index: number; seconds: number; hints: number; value: string };
  furthestIndex?: number;
  answers?: Record<number, { correct: boolean; value: string }>;
  /** First-attempt grade per word; retries never change it. */
  graded: Record<string, Grade>;
  newIds: string[];
  reviewIds: string[];
  readingUnit?: string;
  contexts?: Record<string, import("./contextReview").ContextQuestion>;
  /** Answer shown but not yet continued; survives reload without double counting. */
  pending?: { correct: boolean; value: string };
  finished?: number;
}

export interface DayStat {
  n: number; // new words met
  r: number; // graded reviews (first attempts)
  c: number; // correct first attempts
  t: number; // active seconds
}

export interface TypingRound {
  id?: string;
  at: number;
  mode: "word" | "sentence" | "dictation";
  items: number;
  wpm: number;
  accuracy: number;
}

export interface Progress {
  studyRecords?: StudyRecords;
  sync?: ProgressSync;
  version: 2;
  datasetId: string;
  cards: Record<string, CardState>;
  bookmarks: string[];
  ngslKnown: string[];
  contextKnown: string[];
  ethanCards: Record<string, CardState | null>;
  courseUnits: Record<string, CourseUnitIdentity[]>;
  /** Stable subtitle unit IDs, grouped by course track. Independent of review enrollment. */
  courseBookmarks: Record<string, string[]>;
  dailyWordQueue: string[];
  days: Record<string, DayStat>;
  typing: TypingRound[];
  session: ActiveSession | null;
  pausedDaily?: ActiveSession;
  pausedReading?: Record<string, ActiveSession>;
  excludedClozeTerms?: string[];
  readingSources?: Record<string, { id: string; unit: string; sentence: string; audio?: PreviewAudioClip }>;
  personal?: Record<string, { term: string; meaning: string; sentence?: string; paused?: boolean; changed?: number; card?: CardState }>;
  /** Rolling list of recent mistakes, newest first. */
  mistakes: string[];
}

export interface Settings {
  accent: Accent;
  autoplay: boolean;
  finishExample: boolean;
  dailyNew: number;
  retention: number;
  theme: "system" | "light" | "dark";
  sfx: boolean;
  revisionDetection: boolean;
  spell: boolean;
  startLevel: number;
  onboarded: boolean;
  dataset: "open" | "private";
  ambience: "off" | "stars" | "rain" | "sea" | "forest" | "fire" | "voyage" | "cafe";
  ambienceVolume: number;
  splash: boolean;
}

export const defaultSettings: Settings = {
  accent: "uk",
  autoplay: true,
  finishExample: false,
  dailyNew: 10,
  retention: 0.9,
  theme: "dark",
  sfx: true,
  revisionDetection: false,
  spell: true,
  startLevel: 0,
  onboarded: false,
  dataset: "open",
  ambience: "stars",
  ambienceVolume: 0.45,
  splash: true,
};

export const emptyProgress = (datasetId: string): Progress => ({
  version: 2,
  datasetId,
  cards: {},
  bookmarks: [],
  ngslKnown: [],
  contextKnown: [],
  ethanCards: {},
  courseUnits: {},
  courseBookmarks: {},
  dailyWordQueue: [],
  days: {},
  typing: [],
  session: null,
  mistakes: [],
});

export const dayKey = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const SETTINGS_KEY = "word-atlas:settings";
const progressKey = (id: string) => `word-atlas:v2:${id}`;

function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

/* ---------- validation (backups and stored data are untrusted) ---------- */

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const num = (v: unknown, lo = -Infinity, hi = Infinity) => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;

function validCard(v: unknown): v is CardState {
  return (
    isObj(v) &&
    num(v.due, 0) &&
    num(v.s, 0) &&
    num(v.d, 0, 11) &&
    num(v.el, 0) &&
    num(v.sd, 0) &&
    num(v.ls, 0) &&
    num(v.reps, 0) &&
    num(v.lapses, 0) &&
    [0, 1, 2, 3].includes(v.st as number) &&
    (v.last === undefined || num(v.last, 0)) &&
    num(v.seen, 0) &&
    (v.journal === undefined || validReviewJournal(v.journal, validCard))
  );
}

export function sanitizeProgress(v: unknown, datasetId: string): Progress {
  const out = emptyProgress(datasetId);
  if (!isObj(v) || v.version !== 2) return out;
  if (validSync(v.sync)) out.sync = structuredClone(v.sync);
  if (isObj(v.studyRecords)) {
    out.studyRecords = {};
    for (const [key, value] of Object.entries(v.studyRecords)) if (validStudyRecord(key, value)) out.studyRecords[key] = value;
  }
  if (isObj(v.cards)) for (const [k, c] of Object.entries(v.cards)) if (validCard(c)) out.cards[k] = c;
  if (Array.isArray(v.bookmarks)) out.bookmarks = v.bookmarks.filter((x): x is string => typeof x === "string").slice(0, 20000);
  if (Array.isArray(v.dailyWordQueue)) {
    out.dailyWordQueue = [...new Set(v.dailyWordQueue.filter((id): id is string =>
      typeof id === "string" && !!id && !Object.hasOwn(out.cards, id)))].slice(0, 10000);
  }
  if (Array.isArray(v.ngslKnown)) {
    out.ngslKnown = [...new Set(v.ngslKnown.filter((id): id is string => typeof id === "string"))].slice(0, 10000);
  }
  if (Array.isArray(v.contextKnown)) {
    out.contextKnown = [...new Set(v.contextKnown.filter((id): id is string => typeof id === "string" && !!id))].slice(0, 20000);
  }
  if (isObj(v.ethanCards)) {
    for (const [id, card] of Object.entries(v.ethanCards)) {
      if (/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) && (card === null || validCard(card))) {
        out.ethanCards[id] = card;
      }
    }
  }
  if (isObj(v.courseUnits)) {
    out.courseUnits = Object.fromEntries(Object.entries(v.courseUnits).filter(([id, units]) =>
      /^[a-z0-9][a-z0-9_-]{0,79}$/i.test(id) && Array.isArray(units)).slice(0, 2000).map(([id, units]) => {
      const seen = new Set<string>();
      const indexes = new Set<number>();
      return [id, (units as unknown[]).filter((unit): unit is CourseUnitIdentity => {
        if (!isObj(unit) || typeof unit.id !== "string" || !unit.id || unit.id.length > 2000 ||
          !Array.isArray(unit.cueIds) || !unit.cueIds.length || unit.cueIds.some((cueId) => typeof cueId !== "string" || !cueId || cueId.length > 160) ||
          !Number.isSafeInteger(unit.progressIndex) || (unit.progressIndex as number) < 0 || seen.has(unit.id) || indexes.has(unit.progressIndex as number)) return false;
        seen.add(unit.id); indexes.add(unit.progressIndex as number); return true;
      }).slice(0, 50000)];
    }));
  }
  if (isObj(v.courseBookmarks)) {
    out.courseBookmarks = Object.fromEntries(Object.entries(v.courseBookmarks)
      .filter(([id, units]) => /^[a-z0-9][a-z0-9_-]{0,79}$/i.test(id) && Array.isArray(units))
      .slice(0, 2000).map(([id, units]) => [id, [...new Set((units as unknown[])
        .filter((unit): unit is string => typeof unit === "string" && !!unit && unit.length <= 2000))].slice(0, 50000)]));
  }
  if (Array.isArray(v.mistakes)) out.mistakes = v.mistakes.filter((x): x is string => typeof x === "string").slice(0, 300);
  if (isObj(v.days))
    for (const [k, d] of Object.entries(v.days))
      if (/^\d{4}-\d{2}-\d{2}$/.test(k) && isObj(d) && num(d.n, 0) && num(d.r, 0) && num(d.c, 0) && num(d.t, 0))
        out.days[k] = { n: d.n as number, r: d.r as number, c: d.c as number, t: d.t as number };
  if (Array.isArray(v.typing))
    out.typing = v.typing
      .filter(
        (t): t is TypingRound =>
          isObj(t) && (t.id === undefined || (typeof t.id === "string" && !!t.id && t.id.length <= 200)) &&
          num(t.at, 0) && ["word", "sentence", "dictation"].includes(t.mode as string) && num(t.items, 0) && num(t.wpm, 0, 400) && num(t.accuracy, 0, 100),
      )
      .slice(-500);
  if (Array.isArray(v.excludedClozeTerms))
    out.excludedClozeTerms = v.excludedClozeTerms.filter((word): word is string => typeof word === "string" && !!word.trim());
  if (isObj(v.readingSources)) {
    out.readingSources = {};
    for (const [key, row] of Object.entries(v.readingSources)) {
      if (!key.startsWith("source:") || !isObj(row) || typeof row.id !== "string" || typeof row.unit !== "string" || typeof row.sentence !== "string") continue;
      const a = row.audio;
      const audio = isObj(a) && typeof a.collection === "string" && typeof a.track === "string" &&
        /^[a-z0-9_-]+$/i.test(a.collection) && /^[a-z0-9_-]+$/i.test(a.track) &&
        typeof a.start === "number" && typeof a.end === "number" && a.end > a.start ?
        {collection:a.collection,track:a.track,start:a.start,end:a.end,paragraphText:typeof a.paragraphText==="string"?a.paragraphText:undefined} : undefined;
      out.readingSources[key] = {id:row.id,unit:row.unit,sentence:row.sentence,audio};
    }
  }
  if (isObj(v.personal)) {
    out.personal = {};
    for (const [id, item] of Object.entries(v.personal)) {
      if (!id.startsWith("personal:") || !isObj(item) || typeof item.term !== "string" || typeof item.meaning !== "string") continue;
      out.personal[id] = { term: item.term, meaning: item.meaning, paused:item.paused===true || undefined, changed:typeof item.changed==="number"?item.changed:undefined,
        sentence: typeof item.sentence === "string" ? item.sentence : undefined,
        card: validCard(item.card) ? item.card : undefined };
    }
  }
  const validSession = (x: unknown): x is ActiveSession => isObj(x) && typeof x.id === "string" &&
    num(x.started, 0) && Array.isArray(x.newIds) && Array.isArray(x.reviewIds) &&
    Array.isArray(x.steps) && num(x.index, 0) && isObj(x.graded);
  if (validSession(v.pausedDaily)) out.pausedDaily = v.pausedDaily;
  if (isObj(v.pausedReading)) {
    out.pausedReading = {};
    for (const [key, value] of Object.entries(v.pausedReading))
      if (validSession(value) && key === "unit:" + value.readingUnit) out.pausedReading[key] = value;
  }
  if (validSession(v.session)) out.session = v.session;
  return out;
}

export function sanitizeSettings(v: unknown): Settings {
  const s = { ...defaultSettings };
  if (!isObj(v)) return s;
  if (v.accent === "uk" || v.accent === "us") s.accent = v.accent;
  if (typeof v.autoplay === "boolean") s.autoplay = v.autoplay;
  s.finishExample = s.autoplay && v.finishExample === true;
  if (num(v.dailyNew, 0, 100)) s.dailyNew = Math.round(v.dailyNew as number);
  if (num(v.retention, 0.7, 0.97)) s.retention = v.retention as number;
  if (v.theme === "system" || v.theme === "light" || v.theme === "dark") s.theme = v.theme;
  if (typeof v.sfx === "boolean") s.sfx = v.sfx;
  if (typeof v.revisionDetection === "boolean") s.revisionDetection = v.revisionDetection;
  if (typeof v.spell === "boolean") s.spell = v.spell;
  if (num(v.startLevel, 0, 5)) s.startLevel = Math.round(v.startLevel as number);
  if (typeof v.onboarded === "boolean") s.onboarded = v.onboarded;
  if (v.dataset === "open" || v.dataset === "private") s.dataset = v.dataset;
  if (["off", "stars", "rain", "sea", "forest", "fire", "voyage", "cafe"].includes(v.ambience as string)) s.ambience = v.ambience as Settings["ambience"];
  if (num(v.ambienceVolume, 0, 1)) s.ambienceVolume = v.ambienceVolume as number;
  if (typeof v.splash === "boolean") s.splash = v.splash;
  return s;
}

/* ---------- store ---------- */

interface State {
  progress: Progress;
  settings: Settings;
  saveError: boolean;
}

let state: State = {
  progress: emptyProgress("word-atlas-open"),
  settings: sanitizeSettings(read(SETTINGS_KEY)),
  saveError: false,
};
const listeners = new Set<() => void>();
let saveTimer: number | undefined;
/** Only write when this tab changed something, so idle tabs never clobber newer data. */
let dirty = false;
/** Progress is written only after it has been read from storage for this dataset. */
let loadedId: string | null = null;

function emit() {
  listeners.forEach((l) => l());
}

function scheduleSave() {
  dirty = true;
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(flush, 250);
}

export function flush() {
  window.clearTimeout(saveTimer);
  if (!dirty) return;
  const progressOk = loadedId !== state.progress.datasetId || write(progressKey(state.progress.datasetId), state.progress);
  const ok = progressOk && write(SETTINGS_KEY, state.settings);
  dirty = !ok; // keep the change pending so a later flush retries after a transient failure (e.g. quota)
  if (ok === state.saveError) {
    state = { ...state, saveError: !ok };
    emit();
  }
}

/** Another tab saved: adopt its data instead of keeping a stale copy. */
export function onExternalStorage(key: string | null, newValue: string | null) {
  if (!newValue) return;
  // But never over an unsaved change this tab made: adopting would drop the pending
  // bookmark/review edit, which the next flush would otherwise persist.
  if (dirty) return;
  try {
    if (key === SETTINGS_KEY) state = { ...state, settings: sanitizeSettings(JSON.parse(newValue)) };
    else if (key === progressKey(state.progress.datasetId)) state = { ...state, progress: sanitizeProgress(JSON.parse(newValue), state.progress.datasetId) };
    else return;
    emit();
  } catch {
    /* ignore malformed writes */
  }
}

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", flush);
  document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && flush());
  window.addEventListener("storage", (e) => onExternalStorage(e.key, e.newValue));
}

export const store = {
  get: () => state,
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  useDataset(datasetId: string) {
    flush();
    state = { ...state, progress: sanitizeProgress(read(progressKey(datasetId)), datasetId) };
    loadedId = datasetId;
    emit();
  },
  progress(fn: (p: Progress) => Progress) {
    state = { ...state, progress: trackProgressChange(state.progress, fn(state.progress)) };
    emit();
    scheduleSave();
  },
  settings(patch: Partial<Settings>) {
    const settings = { ...state.settings, ...patch };
    state = { ...state, progress: trackSettingsChange(state.progress, state.settings, settings), settings };
    emit();
    scheduleSave();
  },
  /** Remote materialization is not a fresh learning action; preserve the active local session. */
  applySynced(progress: Progress, settings: Settings) {
    if (progress.datasetId !== state.progress.datasetId) throw new Error("同步期间词库已切换，请重试。");
    state = { ...state, progress: { ...progress, session: state.progress.session, pausedDaily: state.progress.pausedDaily, pausedReading: state.progress.pausedReading },
      settings: { ...settings, onboarded: state.settings.onboarded, dataset: state.settings.dataset } };
    dirty = true; emit(); flush();
    if (state.saveError) throw new Error("浏览器无法保存同步结果；本机与云端副本均已保留。");
  },
};

export function useStore<T>(select: (s: State) => T): T {
  return useSyncExternalStore(store.subscribe, () => select(state), () => select(state));
}

export function bumpDay(p: Progress, patch: Partial<DayStat>): Progress {
  const k = dayKey();
  const d = p.days[k] ?? { n: 0, r: 0, c: 0, t: 0 };
  return {
    ...p,
    days: {
      ...p.days,
      [k]: { n: d.n + (patch.n ?? 0), r: d.r + (patch.r ?? 0), c: d.c + (patch.c ?? 0), t: d.t + (patch.t ?? 0) },
    },
  };
}

export function toggleBookmark(id: string) {
  store.progress((p) => ({
    ...p,
    bookmarks: p.bookmarks.includes(id) ? p.bookmarks.filter((x) => x !== id) : [id, ...p.bookmarks],
  }));
}

/* ---------- backup ---------- */

export function exportBackup() {
  if (typeof localStorage !== "undefined") {
    const progress = captureStudyRecords(state.progress, localStorage);
    if (progress !== state.progress) { state = { ...state, progress }; dirty = true; emit(); }
  }
  flush();
  const { progress, settings } = state;
  return JSON.stringify({ app: "word-atlas", version: 2, exported: new Date().toISOString(), progress: { ...progress, pausedDaily: undefined, pausedReading: undefined, session: null }, settings }, null, 1);
}

function markDirty() {
  dirty = true;
}

export function importBackup(text: string): { ok: true; cards: number } | { ok: false; error: string } {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: "文件不是有效的 JSON。" };
  }
  if (!isObj(data) || data.app !== "word-atlas" || data.version !== 2 || !isObj(data.progress))
    return { ok: false, error: "这不是词光的学习备份。" };
  const id = state.progress.datasetId;
  if (data.progress.sync !== undefined && !validSync(data.progress.sync)) return { ok: false, error: "同步记录格式不兼容或已损坏。" };
  if (data.progress.studyRecords !== undefined && (!isObj(data.progress.studyRecords) ||
      !Object.entries(data.progress.studyRecords).every(([key, value]) => validStudyRecord(key, value))))
    return { ok: false, error: "句子学习记录格式不兼容或已损坏。" };
  if (data.progress.datasetId !== id) return { ok: false, error: "备份来自另一个词库，请先切换到对应词库。" };
  // Reject an unsupported inner version instead of letting sanitizeProgress empty it and overwrite real cards.
  if (data.progress.version !== 2) return { ok: false, error: "备份的数据版本不受支持，未做改动。" };
  const progress = sanitizeProgress({ ...data.progress, pausedDaily: undefined, pausedReading: undefined, session: null }, id);
  state = { ...state, progress, settings: { ...sanitizeSettings(data.settings), onboarded: true } };
  emit();
  markDirty();
  flush();
  return { ok: true, cards: Object.keys(progress.cards).length };
}

export function resetProgress() {
  try {
    const keys = Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index)).filter((key): key is string => !!key && sharedStudyKey(key));
    for (const key of keys) localStorage.removeItem(key);
  } catch { /* Main progress save still reports storage errors. */ }
  state = { ...state, progress: emptyProgress(state.progress.datasetId) };
  emit();
  markDirty();
  flush();
}
