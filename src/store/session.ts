import type { Atlas, WordRef } from "../atlas/types";
import { MEDIA } from "../atlas/types";
import { hashSeed, normalize, shuffle } from "../lib/text";
import { isMastered, review, Rating, type Grade } from "./srs";
import { bumpDay, dayKey, store, type ActiveSession, type Progress, type QuizKind, type Settings, type Step } from "./store";

export const knownWordIds = (p: Progress) => new Set([...p.ngslKnown, ...p.contextKnown]);
export const learnedWordIds = (p: Progress) => new Set([...Object.keys(p.cards), ...p.ngslKnown, ...p.contextKnown]);

export type WordStatus = "学习中" | "语境已会" | "已掌握";
const statusCache = new WeakMap<Progress, ReadonlyMap<string, WordStatus>>();

export function wordStatuses(p: Progress): ReadonlyMap<string, WordStatus> {
  const cached = statusCache.get(p);
  if (cached) return cached;
  const statuses = new Map<string, WordStatus>();
  for (const [id, card] of Object.entries(p.cards)) statuses.set(id, isMastered(card) ? "已掌握" : "学习中");
  for (const id of p.contextKnown) {
    if (statuses.get(id) !== "已掌握") statuses.set(id, "语境已会");
  }
  for (const id of p.ngslKnown) statuses.set(id, "已掌握");
  statusCache.set(p, statuses);
  return statuses;
}

export function wordStatus(p: Progress, id: string) {
  return wordStatuses(p).get(id) ?? null;
}

// Only trim unanswered steps. Answers and drafts are indexed by position.
export function filterRemaining(s: ActiveSession, keep: (step: Step) => boolean): ActiveSession | undefined {
  const boundary = s.furthestIndex ?? s.index;
  const steps = s.steps.filter((step, i) =>
    i < boundary || (i === boundary && s.pending) || s.answers?.[i] || s.graded[step.id] || keep(step)
  );
  if (steps.length === s.steps.length) return s;
  if (steps.length <= boundary) return;
  const retained = new Set(steps.slice(boundary).map(step => step.id));
  const counted = (id: string) => retained.has(id) || id in s.graded;
  return { ...s, steps, newIds: s.newIds.filter(counted), reviewIds: s.reviewIds.filter(counted),
    draft: steps[boundary] === s.steps[boundary] ? s.draft : undefined };
}

/** Removing a manual confirmation reveals the existing context/FSRS state (undo semantics). */
export function setManualKnown(p: Progress, ids: readonly string[], known: boolean): Progress {
  const picked = new Set(ids);
  const session = known && p.session && !p.session.finished && !p.session.readingUnit
    ? filterRemaining(p.session, step => !picked.has(step.id)) ?? null
    : p.session;
  return { ...p, session, ngslKnown: known ? [...new Set([...p.ngslKnown, ...ids])] : p.ngslKnown.filter((id) => !picked.has(id)) };
}

export function setContextKnown(p: Progress, ids: readonly string[], known: boolean): Progress {
  const picked = new Set(ids);
  return { ...p, contextKnown: known ? [...new Set([...p.contextKnown, ...ids])] : p.contextKnown.filter((id) => !picked.has(id)) };
}

/** A manual correction applies to the word everywhere, including daily selection. */
export function setWordStatus(p: Progress, id: string, status: "学习中" | "已掌握", now = Date.now(), retention = 0.9): Progress {
  if (wordStatus(p, id) === status) return p;
  const next = {
    ...p,
    contextKnown: p.contextKnown.filter((wordId) => wordId !== id),
    ngslKnown: p.ngslKnown.filter((wordId) => wordId !== id),
  };
  if (status === "已掌握") return { ...next, ngslKnown: [...next.ngslKnown, id] };
  return {
    ...next,
    cards: { ...p.cards, [id]: review(p.cards[id], Rating.Again, now, retention, true) },
    dailyWordQueue: p.dailyWordQueue.filter((wordId) => wordId !== id),
  };
}

export function dueIds(p: Progress, now = Date.now()) {
  const known = knownWordIds(p);
  return Object.entries(p.cards)
    .filter(([id, c]) => !known.has(id) && c.due <= now)
    .sort((a, b) => a[1].due - b[1].due)
    .map(([id]) => id);
}

export function newToday(p: Progress) {
  return p.days[dayKey()]?.n ?? 0;
}

/** Next unseen words along the learning path, starting at the learner's level. */
export function nextNew(atlas: Atlas, p: Progress, settings: Settings, count: number) {
  if (count <= 0) return [];
  const known = knownWordIds(p);
  const out = p.dailyWordQueue.filter((id) => atlas.byId.has(id) && !known.has(id) && !Object.hasOwn(p.cards, id)).slice(0, count);
  const picked = new Set(out);
  const pass = (from: number) => {
    for (const w of atlas.words) {
      if (out.length >= count) return;
      if (w.cefr < from || known.has(w.id) || p.cards[w.id] || picked.has(w.id)) continue;
      out.push(w.id);
      picked.add(w.id);
    }
  };
  pass(settings.startLevel);
  if (out.length < count) pass(0);
  return out;
}

const memory = (p: Progress, id: string) => p.personal?.[id]?.card ?? p.cards[id];

export function todayPlan(atlas: Atlas, p: Progress, s: Settings) {
  const known = knownWordIds(p);
  const personal = Object.keys(p.personal ?? {}).filter(id=>!known.has(id) && !p.personal?.[id].paused);
  const now = Date.now();
  const due = [...dueIds(p,now).filter(id => atlas.byId.has(id)), ...personal.filter(id => (p.personal?.[id].card?.due ?? Infinity) <= now)]
    .sort((a,b) => memory(p,a)!.due - memory(p,b)!.due);
  const newLeft = Math.max(0, s.dailyNew - newToday(p));
  const priority = personal.filter(id => !p.personal?.[id].card).slice(0,newLeft);
  const fresh = [...priority,...nextNew(atlas, p, s, newLeft-priority.length)];
  return { due, fresh, minutes: Math.max(1, Math.round(due.length * 0.25 + fresh.length * 0.9)) };
}

function quizKind(ref: WordRef, p: Progress, s: Settings, salt: number): QuizKind {
  const c = p.cards[ref.id];
  const hasImg = !!(ref.media & MEDIA.img);
  const roll = hashSeed(ref.id + salt) % 100;
  if (!c || c.s < 2) {
    if (hasImg && roll < 45) return "picture";
    return roll < 80 ? "meaning" : "listen";
  }
  if (s.spell && (c.s >= 4 || roll < 35)) return roll < 75 ? "spell" : hasImg ? "picture" : "listen";
  return roll < 50 ? "listen" : hasImg ? "picture" : "meaning";
}

/** Distinct meaning segments of a zh gloss (senses and sub-meanings), with pos tags stripped. */
function senses(zh: string): Set<string> {
  return new Set(zh.split(/[｜|；;，,]/).map((s) => normalize(s.trim().replace(/^[a-z.]+\s*/, ""))).filter(Boolean));
}

/** Distractors that look plausible: same level, similar spelling or length, different meaning. */
export function distractors(atlas: Atlas, ref: WordRef, kind: QuizKind, seed: number) {
  const target = normalize(ref.word);
  const refSenses = senses(ref.zh);
  const scored: [number, WordRef][] = [];
  const pool = atlas.words;
  const start = Math.max(0, ref.order - 400);
  for (let i = start; i < Math.min(pool.length, ref.order + 400); i++) {
    const w = pool[i];
    if (w.id === ref.id || normalize(w.word) === target) continue;
    if ([...senses(w.zh)].some((s) => refSenses.has(s))) continue; // shares a meaning with the answer
    let score = hashSeed(w.id + seed) % 100;
    if (kind === "listen" || kind === "picture") {
      if (w.word[0]?.toLowerCase() === target[0]) score += 120;
      score += Math.max(0, 60 - Math.abs(w.word.length - target.length) * 20);
    } else {
      if (w.cefr === ref.cefr) score += 40;
      if (w.zh.split(" ")[0] === ref.zh.split(" ")[0]) score += 60; // same part of speech
    }
    scored.push([score, w]);
  }
  scored.sort((a, b) => b[0] - a[0]);
  const seen = new Set<string>();
  const picks: string[] = [];
  for (const [, w] of scored) {
    const keys = kind === "meaning" ? [...senses(w.zh)] : [normalize(w.word)];
    if (keys.some((k) => seen.has(k))) continue;
    keys.forEach((k) => seen.add(k));
    picks.push(w.id);
    if (picks.length === 3) break;
  }
  return shuffle([ref.id, ...picks], seed);
}

export function buildSession(atlas: Atlas, p: Progress, s: Settings, opts?: { ids?: string[]; reviewOnly?: boolean }): ActiveSession {
  const seed = Date.now();
  const plan = todayPlan(atlas, p, s);
  const ids = opts?.ids && [...new Set(opts.ids)];
  const reviewIds = ids ? ids.filter(id => memory(p,id)) : plan.due.slice(0, 120);
  const newIds = ids ? ids.filter(id => !memory(p,id)) : opts?.reviewOnly ? [] : plan.fresh;
  const steps: Step[] = [];
  const quiz = (id: string, salt: number): Step => {
    const entry = p.personal?.[id];
    if (entry) return {id, kind:"reading-card", assess:true, word:{term:entry.term,meaning:entry.meaning}};
    const ref = atlas.byId.get(id)!;
    const kind = quizKind(ref, p, s, seed + salt);
    return { id, kind, options: kind === "spell" ? undefined : distractors(atlas, ref, kind, seed + salt) };
  };
  // Reviews first while attention is fresh, then new words in small groups:
  // meet five, then recall those five in a different order.
  reviewIds.forEach((id, i) => steps.push(quiz(id, i)));
  newIds.filter(id=>p.personal?.[id]).forEach(id=>steps.push(quiz(id,0)));
  const atlasNew = newIds.filter(id=>!p.personal?.[id]);
  for (let g = 0; g < atlasNew.length; g += 5) {
    const group = atlasNew.slice(g, g + 5);
    group.forEach((id) => steps.push({ id, kind: "intro" }));
    shuffle(group, seed + g).forEach((id, i) => steps.push(quiz(id, 1000 + g + i)));
  }
  return { id: `s${seed}`, started: seed, steps, index: 0, graded: {}, newIds, reviewIds };
}

export function gradeFor(kind: QuizKind, correct: boolean, ms: number, hinted: boolean): Grade {
  if (!correct) return Rating.Again;
  if (hinted) return Rating.Hard;
  const slow = kind === "spell" ? 20000 : 9000;
  const fast = kind === "spell" ? 6000 : 2500;
  if (ms > slow) return Rating.Hard;
  if (ms < fast && kind === "spell") return Rating.Easy;
  return Rating.Good;
}

/** Apply an answer. Only the first attempt for a word in a session updates memory and stats. */
export function answer(atlas: Atlas, step: Step & { kind: QuizKind }, correct: boolean, grade: Grade, value: string) {
  const { settings } = store.get();
  store.progress((p) => {
    const sess = p.session;
    if (!sess || sess.pending || sess.index < (sess.furthestIndex ?? sess.index) || sess.steps[sess.index] !== step) return p;
    const pending = { correct, value };
    let next: Progress = { ...p, session: { ...sess, draft: undefined, pending, answers: { ...sess.answers, [sess.index]: pending } } };
    const first = !(step.id in sess.graded) && !step.retry;
    if (first) {
      next = {
        ...next,
        cards: { ...next.cards, [step.id]: review(p.cards[step.id], grade, Date.now(), settings.retention) },
        dailyWordQueue: next.dailyWordQueue.filter((id) => id !== step.id),
        session: { ...next.session!, graded: { ...sess.graded, [step.id]: grade } },
        mistakes: correct ? next.mistakes : [step.id, ...next.mistakes.filter((x) => x !== step.id)].slice(0, 300),
      };
      next = bumpDay(next, { r: 1, c: correct ? 1 : 0, n: sess.newIds.includes(step.id) ? 1 : 0 });
    }
    if (!correct) {
      // Practise it again a few steps later in another format; never re-graded.
      const steps = [...next.session!.steps];
      const retries = steps.filter((x) => x.id === step.id && "retry" in x && x.retry).length;
      if (retries < 2) {
        const ref = atlas.byId.get(step.id)!;
        const kind: QuizKind = step.kind === "meaning" ? (ref.media & MEDIA.img ? "picture" : "listen") : "meaning";
        const at = Math.min(steps.length, sess.index + 4);
        steps.splice(at, 0, { id: step.id, kind, retry: true, options: distractors(atlas, ref, kind, Date.now()) });
        next = { ...next, session: { ...next.session!, steps } };
      }
    }
    return next;
  });
}

/** Move to the next step; `seconds` is time spent on this step, capped so idle tabs don't inflate stats. */
export function advance(seconds: number) {
  store.progress((p) => {
    const s = p.session;
    if (!s || s.finished) return p;
    const index = s.index + 1;
    const furthest = s.furthestIndex ?? s.index;
    if (index <= furthest) return { ...p, session: { ...s, index, pending: s.answers?.[index] } };
    const finished = index >= s.steps.length ? Date.now() : undefined;
    const next = bumpDay(p, { t: Math.max(0, Math.min(90, Math.round(seconds))) });
    return { ...next, session: {
      ...s, index, furthestIndex: index, pending: undefined, finished,
      answers: s.pending ? { ...s.answers, [s.index]: s.pending } : s.answers,
    } };
  });
}

export function gradePersonal(p: Progress, id: string, grade: Grade, retention: number, now=Date.now()): Progress {
  const item=p.personal?.[id], s=p.session;
  if(!item || item.paused || !s || s.finished || s.steps[s.index]?.id !== id || s.graded[id] || s.index < (s.furthestIndex ?? s.index)) return p;
  const fresh=!item.card;
  if(item.card && item.card.due > now) return p;
  const card=review(item.card, grade, now, retention);
  return bumpDay({...p,personal:{...p.personal,[id]:{...item,card}},session:{...s,graded:{...s.graded,[id]:grade}}},
    {n:fresh?1:0,r:1,c:grade===Rating.Again?0:1});
}

export function previousStep() {
  store.progress((p) => {
    const s = p.session;
    if (!s || s.index <= 0 || s.finished) return p;
    const index = s.index - 1;
    const answers = s.pending ? { ...s.answers, [s.index]: s.pending } : s.answers;
    const draft = s.draft?.index === s.index ? { ...s.draft, revisited: true } : s.draft;
    return { ...p, session: { ...s, draft, index, answers, furthestIndex: s.furthestIndex ?? s.index, pending: answers?.[index] } };
  });
}

export function sessionStats(s: ActiveSession) {
  const graded = Object.values(s.graded);
  const correct = graded.filter((g) => g !== Rating.Again).length;
  return { total: graded.length, correct, accuracy: graded.length ? Math.round((correct / graded.length) * 100) : 0 };
}

export const masteredCount = (p: Progress) =>
  new Set([...p.ngslKnown, ...Object.keys(p.cards).filter((id) => isMastered(p.cards[id]))]).size;

export function stepBreakdown(session: ActiveSession) {
  let previews = 0, retries = 0;
  const personal = new Set<string>();
  for (const step of session.steps) {
    if (step.kind === "intro" || (step.kind === "reading-card" && !step.assess)) previews++;
    else if ("retry" in step && step.retry) retries++;
    else if (step.kind === "reading-card") personal.add(step.id);
  }
  return { previews, retries, first: session.steps.length - previews - retries, personal: personal.size };
}
