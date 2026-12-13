import assert from "node:assert/strict";
import { test } from "node:test";
import { defaultSettings, emptyProgress, type Progress } from "./store";
import { review, replayReview, Rating } from "./srs";
import { newStamp, syncKey, trackProgressChange, trackSettingsChange, withoutJournal } from "./progressSync";
import { mergeProgressBackups, parseProgressBackup, type ProgressBackup } from "./mergeBackup";

const at = Date.UTC(2026, 10, 20);
const backup = (progress = emptyProgress("test")): ProgressBackup => ({ app: "word-atlas", version: 2,
  exported: new Date(at).toISOString(), progress, settings: { ...defaultSettings } });
const edit = (p: Progress, patch: Partial<Progress>, n: number) => trackProgressChange(p, { ...p, ...patch }, { at: at + n, id: `device-${n}` });
const merge = (a: Progress, b: Progress, base?: Progress) => mergeProgressBackups(backup(a), backup(b), base && backup(base));
const normalize = (value: unknown) => JSON.stringify(value, (_, v) => v && typeof v === "object" && !Array.isArray(v)
  ? Object.fromEntries(Object.keys(v).sort().map((key) => [key, v[key]])) : v);

test("latest operation wins over export time; removed bookmarks remain removed after repeated merges", () => {
  const base = emptyProgress("test");
  const known = edit(base, { ngslKnown: ["cat"], bookmarks: ["cat"], courseBookmarks: { "1": ['["a"]'] } }, 1);
  const learning = edit(known, { ngslKnown: [], cards: { cat: review(undefined, Rating.Again, at + 2) }, bookmarks: [], courseBookmarks: {} }, 2);
  const left = backup(known); left.exported = new Date(at + 10000).toISOString();
  const result = mergeProgressBackups(left, backup(learning));
  assert.deepEqual(result.progress.ngslKnown, []);
  assert.deepEqual(result.progress.bookmarks, []);
  assert.deepEqual(result.progress.courseBookmarks, {});
  assert.equal(result.progress.sync?.clocks[syncKey("bookmark", "cat")].at, at + 2);
  assert.deepEqual(mergeProgressBackups(result, left).progress, result.progress);
});

test("offline review events from a shared card replay once in chronological order", () => {
  const seed = review(undefined, Rating.Good, at);
  const base = { ...emptyProgress("test"), cards: { cat: seed } };
  const a = edit(base, { cards: { cat: review(seed, Rating.Good, at + 86400000) } }, 86400000);
  const b = edit(base, { cards: { cat: review(seed, Rating.Again, at + 172800000) } }, 172800000);
  const result = merge(a, b);
  const expected = replayReview(replayReview(seed, Rating.Good, at + 86400000), Rating.Again, at + 172800000);
  assert.deepEqual(withoutJournal(result.progress.cards.cat), expected);
  assert.equal(result.progress.cards.cat.reps, 3);
  assert.equal(result.progress.cards.cat.journal?.events.length, 3);
  assert.deepEqual(mergeProgressBackups(result, backup(a)).progress.cards.cat, result.progress.cards.cat);
  assert.equal(normalize(merge(a, b)), normalize(merge(b, a)));
  parseProgressBackup(JSON.stringify(result));
});

test("different words, independent statistics and copied events merge without double counting", () => {
  const base = emptyProgress("test"), day = "2026-11-20";
  const a = edit(base, { cards: { cat: review(undefined, Rating.Good, at) }, days: { [day]: { n: 1, r: 1, c: 1, t: 3 } } }, 1);
  const b = edit(base, { cards: { dog: review(undefined, Rating.Good, at + 2) }, days: { [day]: { n: 1, r: 1, c: 1, t: 5 } } }, 2);
  const result = merge(a, b);
  assert.deepEqual(Object.keys(result.progress.cards), ["cat", "dog"]);
  assert.deepEqual(result.progress.days[day], { n: 2, r: 2, c: 2, t: 8 });
  assert.deepEqual(mergeProgressBackups(result, backup(a)).progress.days, result.progress.days);
  assert.equal(normalize(merge(a, b)), normalize(merge(b, a)));
});

test("three devices converge independent of merge grouping", () => {
  const base = emptyProgress("test");
  const a = edit(base, { ngslKnown: ["cat"] }, 1);
  const b = edit(base, { ngslKnown: ["dog"] }, 2);
  const c = edit(base, { contextKnown: ["cat"] }, 3);
  const ab_c = mergeProgressBackups(merge(a, b), backup(c));
  const a_bc = mergeProgressBackups(backup(a), merge(b, c));
  assert.equal(normalize(ab_c), normalize(a_bc));
  assert.deepEqual(ab_c.progress.ngslKnown, ["dog"]);
  assert.deepEqual(ab_c.progress.contextKnown, ["cat"]);
});

test("course removal is a tombstone and a fresh enrollment does not resurrect older reviews", () => {
  const id = "dictation-1-0", base = emptyProgress("test");
  const enrolled = edit(base, { ethanCards: { [id]: null } }, 1);
  const studied = edit(enrolled, { ethanCards: { [id]: review(undefined, Rating.Good, at + 10) } }, 10);
  const removed = edit(studied, { ethanCards: {} }, 20);
  assert.deepEqual(merge(removed, studied).progress.ethanCards, {});
  const readded = edit(removed, { ethanCards: { [id]: null } }, 30);
  assert.equal(merge(readded, studied).progress.ethanCards[id], null);
  const newStudy = edit(readded, { ethanCards: { [id]: review(undefined, Rating.Good, at + 40) } }, 40);
  assert.equal(merge(newStudy, studied).progress.ethanCards[id]?.reps, 1);
});

test("daily baselines from old exports are not added together", () => {
  const day = "2026-11-20";
  const base = { ...emptyProgress("test"), days: { [day]: { n: 3, r: 3, c: 3, t: 10 } } };
  const a = edit(base, { days: { [day]: { n: 4, r: 4, c: 4, t: 15 } } }, 1);
  const b = edit(base, { days: { [day]: { n: 4, r: 4, c: 3, t: 17 } } }, 2);
  assert.deepEqual(merge(a, b).progress.days[day], { n: 5, r: 5, c: 4, t: 22 });
  const oldA = { ...base, days: { [day]: { n: 5, r: 5, c: 5, t: 30 } } };
  assert.throws(() => merge(base, oldA), /旧记录没有操作时间/);
  assert.deepEqual(merge(base, oldA, base).progress.days, oldA.days);
});

test("legacy disagreements are explicit; a common baseline resolves one-sided changes", () => {
  const base = emptyProgress("test");
  const old = { ...base, ngslKnown: ["cat"] };
  assert.throws(() => merge(base, old), /旧记录没有操作时间/);
  assert.deepEqual(merge(base, old, base).progress.ngslKnown, ["cat"]);
  const initial = withoutJournal(review(undefined, Rating.Good, at));
  const a = { ...base, cards: { cat: initial } };
  const b = { ...base, cards: { cat: withoutJournal(review(initial, Rating.Good, at + 86400000)) } };
  assert.throws(() => merge(a, b), /旧记录没有操作时间/);
  assert.deepEqual(merge(a, b, a).progress.cards.cat, b.cards.cat);
});

test("same millisecond operations resolve deterministically and settings have their own clocks", () => {
  const base = emptyProgress("test");
  const a = trackProgressChange(base, { ...base, bookmarks: ["cat"] }, { at, id: "a" });
  const b = trackProgressChange(a, { ...a, bookmarks: [] }, { at, id: "b" });
  assert.deepEqual(merge(a, b).progress.bookmarks, []);
  const settings = { ...defaultSettings, accent: "us" as const };
  const right = backup(trackSettingsChange(base, defaultSettings, settings, { at, id: "settings" })); right.settings = settings;
  assert.equal(mergeProgressBackups(backup(base), right).settings.accent, "us");
});

test("incompatible datasets, damaged logs and subtitle alias collisions are rejected", () => {
  const base = emptyProgress("test");
  assert.throws(() => mergeProgressBackups(backup(base), backup(emptyProgress("other"))), /不同词库/);
  const a = { ...base, courseUnits: { "1": [{ id: "a", cueIds: ["a"], progressIndex: 0 }] } };
  const b = { ...base, courseUnits: { "1": [{ id: "b", cueIds: ["b"], progressIndex: 0 }] } };
  assert.throws(() => merge(a, b), /字幕数字别名冲突/);
  const valid = backup({ ...base, cards: { cat: review(undefined, Rating.Good, at) } });
  const damaged = structuredClone(valid); damaged.progress.cards.cat.due++;
  assert.throws(() => parseProgressBackup(JSON.stringify(damaged)), /日志与排程不一致/);
  const duplicate = structuredClone(valid); duplicate.progress.cards.cat.journal!.events.push({ ...duplicate.progress.cards.cat.journal!.events[0], grade: Rating.Again });
  assert.throws(() => parseProgressBackup(JSON.stringify(duplicate)), /操作 ID/);
  assert.ok(parseProgressBackup(JSON.stringify(valid)).progress.cards.cat.journal);
  assert.notEqual(newStamp().id, newStamp().id);
});

test("same-millisecond reviews and local writes remain exportable and ordered", () => {
  let card = review(undefined, Rating.Good, at);
  for (let i = 0; i < 20; i++) card = review(card, i % 2 ? Rating.Good : Rating.Again, at);
  assert.equal(parseProgressBackup(JSON.stringify(backup({ ...emptyProgress("test"), cards: { cat: card } }))).progress.cards.cat.reps, 21);
  assert.ok(newStamp().at < newStamp().at);
});

test("identical typing rounds on two devices remain distinct while copies are deduplicated", () => {
  const base = emptyProgress("test");
  const round = { at, mode: "word" as const, items: 2, wpm: 30, accuracy: 100 };
  const a = edit(base, { typing: [round] }, 1);
  const b = edit(base, { typing: [{ ...round }] }, 2);
  const merged = merge(a, b);
  assert.equal(merged.progress.typing.length, 2);
  assert.equal(mergeProgressBackups(merged, backup(a)).progress.typing.length, 2);
});

test("course enrollment generations do not drop a review when logical clocks run a millisecond ahead", () => {
  const id = "dictation-1-0", base = emptyProgress("test");
  const enrolled = edit(base, { ethanCards: { [id]: null } }, 10);
  const studied = edit(enrolled, { ethanCards: { [id]: review(undefined, Rating.Good, at + 9) } }, 11);
  assert.equal(merge(studied, enrolled).progress.ethanCards[id]?.reps, 1);
  parseProgressBackup(JSON.stringify(merge(studied, enrolled)));
});

test("an old sync service dropping finishExample cannot stamp the fallback default", () => {
  const base = backup();
  const settings = { ...base.settings, autoplay: true, finishExample: true };
  const progress = trackSettingsChange(base.progress, base.settings, settings, newStamp(at));
  const local = { ...base, settings, progress };
  const legacy = parseProgressBackup(JSON.stringify({ ...local, settings: { ...settings, finishExample: undefined } }));
  const key = syncKey("setting", "finishExample");
  assert.equal(legacy.progress.sync?.clocks[key], undefined);
  for (const [a,b] of [[local,legacy],[legacy,local]]) {
    const merged = mergeProgressBackups(a,b,base);
    assert.equal(merged.settings.finishExample,true);
    assert.deepEqual(merged.progress.sync?.clocks[key],progress.sync?.clocks[key]);
    assert.equal(mergeProgressBackups(merged,legacy).settings.finishExample,true);
  }
  const explicit = { ...local, settings: { ...settings, finishExample: false } };
  assert.throws(() => mergeProgressBackups(local,explicit), /相同操作标识/);
  const newer = trackSettingsChange(progress,settings,explicit.settings,newStamp(at+1));
  assert.equal(mergeProgressBackups(local,{ ...explicit,progress:newer }).settings.finishExample,false);
});
