import {reviewSource} from "../features/courses/ethanLibrary";
import {personalReviewMessage} from "../features/vocabulary/collectWords";
import { needsPractice } from "./wordRegistry";
import { collect } from "../features/vocabulary/collectWords";
import { localDictionary } from "../features/dictionary/dictionary";
import { store } from "./store";
import assert from "node:assert/strict";
import { test } from "node:test";
import { enroll, reliable } from "../features/vocabulary/collectWords";
import { setManualKnown } from "./wordStatus";
import { buildSession, gradePersonal, todayPlan } from "./session";
import { defaultSettings, emptyProgress, dayKey, sanitizeProgress } from "./store";
import { mergeProgressBackups, type ProgressBackup } from "./mergeBackup";
import { Rating } from "./srs";
import type { Atlas } from "../atlas/types";
const atlas = { words: [], byId: new Map() } as unknown as Atlas;
const item = { course: "1", word: "hoodie", sentence: "A hoodie.", index: 0, start: 1, end: 2, reason: "peek" };
const key = "personal:hoodie";
const p = enroll(emptyProgress("test"), item, "连帽衫");
test("only reliable cues enroll, historical imports do not score or duplicate entries", () => {
  assert.equal(reliable(item), true);
  for (const reason of ["lookup", "revised"]) assert.equal(reliable({ ...item, reason }), false);
  assert.equal(reliable({ ...item, word: "boom-to" }), false);
  assert.equal(enroll(p, item, "x"), p);
  assert.deepEqual(p.days, {});
  assert.deepEqual(todayPlan(atlas, p, defaultSettings).fresh, [key]);
});
test("personal grading shares the daily quota and round-trip keeps the FSRS card", () => {
  const session = buildSession(atlas, p, defaultSettings);
  assert.equal(session.steps.length, 1);
  const now = Date.now();
  const next = gradePersonal({ ...p, session }, key, Rating.Good, 0.9, now);
  assert.equal(next.days[dayKey()].n, 1);
  assert.equal(next.days[dayKey()].r, 1);
  assert.equal(gradePersonal(next, key, Rating.Good, 0.9, now), next);
  assert.equal(todayPlan(atlas, next, defaultSettings).fresh.length, 0);
  const due = gradePersonal({ ...p, session }, key, Rating.Good, 0.9, now - 86400000);
  assert.deepEqual(todayPlan(atlas, due, defaultSettings).due, [key]);
  assert.deepEqual(buildSession(atlas, due, defaultSettings, { reviewOnly: true }).reviewIds, [key]);
  assert.equal(sanitizeProgress(next, "test").personal?.[key].card?.reps, 1);
});
test("two devices preserve independent chapter sources and pause state", () => {
  const make = (unit: string, changed: number): ProgressBackup => ({
    app: "word-atlas",
    version: 2,
    settings: defaultSettings,
    exported: new Date().toISOString(),
    progress: {
      ...p,
      personal: { [key]: { ...p.personal![key], paused: changed === 2, changed } },
      readingSources: { ["source:" + unit]: { unit, sentence: unit, id: key } },
    },
  });
  const merged = mergeProgressBackups(make("a", 1), make("b", 2));
  const result = sanitizeProgress(merged.progress, "test");
  assert.equal(Object.keys(result.readingSources!).length, 2);
  assert.equal(result.personal![key].paused, true);
  assert.equal(todayPlan(atlas, result, defaultSettings).fresh.length, 0);
});

test("existing atlas history queues once and never simulates an incorrect answer", () => {
  const row = { ...item, wordId: "atlas-1" };
  const next = enroll(emptyProgress("test"), row, "");
  assert.deepEqual(next.dailyWordQueue, ["atlas-1"]);
  assert.equal(enroll(next, row, ""), next);
  assert.deepEqual(next.cards, {});
  assert.deepEqual(next.days, {});
});

test("a new spelling hint saves one dictionary entry; lookup-only and missing definitions stay pending", async (t) => {
  Object.assign(globalThis, {
    window: {
      setTimeout() {
        return 0;
      },
      clearTimeout() {},
    },
  });
  t.mock.method(localDictionary, "lookup", async (term: string) =>
    term === "hoodie" ? { senses: [{ translations: ["连帽衫"] }] } : null,
  );
  const records = Object.fromEntries(
    ["hoodie", "missing", "lookup"].map((word) => [word, { id: word, at: 1, value: { ...item, word } }]),
  );
  store.progress(() => ({ ...emptyProgress("test"), studyRecords: records }));
  await collect({ ...item, reason: "lookup" });
  assert.equal(store.get().progress.personal, undefined);
  await collect({ ...item, word: "missing" });
  assert.equal(store.get().progress.personal, undefined);
  assert.match(personalReviewMessage(store.get().progress,"missing",true),/待确认/);
  await collect({ ...item, reason:"manual", word:"missing" },"课程释义");
  assert.equal(store.get().progress.personal?.["personal:missing"].meaning,"课程释义");
  await Promise.all([collect(item), collect(item)]);
  assert.deepEqual(Object.keys(store.get().progress.personal!), ["personal:missing",key]);
  assert.equal(store.get().progress.personal![key].meaning, "连帽衫");
  assert.deepEqual(store.get().progress.days, {});
});

test("personal known status blocks enrollment and scheduling until undone", () => {
  const before = setManualKnown(emptyProgress("test"), [key], true);
  assert.equal(enroll(before,item,"hoodie"),before);
  const known = setManualKnown(p,[key],true);
  assert.equal(needsPractice(known,key),false);
  assert.deepEqual(todayPlan(atlas,known,defaultSettings).fresh,[]);
  assert.deepEqual(todayPlan(atlas,setManualKnown(known,[key],false),defaultSettings).fresh,[key]);
  assert.deepEqual(known.days,{});
});

test("course review reports actual personal enrollment without changing daily grades",()=>{
  assert.match(personalReviewMessage(p,"hoodie",true),/个人词库.*每日计划/);
  assert.match(personalReviewMessage({...p,ngslKnown:[key]},"hoodie",true),/认识/);
  assert.match(personalReviewMessage({...p,personal:{[key]:{...p.personal![key],paused:true}}},"hoodie",true),/暂停/);
  assert.match(personalReviewMessage(emptyProgress("test"),"hoodie",false),/未能保存/);
});

test("course review uses stable cue index for repeats and vocabulary for editorial sentences",()=>{
  const term={id:"nightstand",text:"nightstand",meaning:"bedside table"};
  const lines=[1,2].map(i=>({start:i,end:i+1,en:"on the nightstand",zh:"",group:"a",progressIndex:i+40,vocabulary:i===2?[term]:[]}));
  const card={...term,prompt:"",sentence:"My phone is on the nightstand."};
  assert.equal(reviewSource(card,lines,"1")?.index,42);
  assert.equal(reviewSource({...card,id:"episode-1-42-nightstand",sentence:lines[0].en},lines,"1")?.start,2);
});
