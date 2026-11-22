import assert from "node:assert/strict";
import { test } from "node:test";
import { nextSentenceState, type SentenceReviewState } from "./sentenceReviewState";
const active = (): SentenceReviewState => ({status:"active",days:[],lastDay:"",lastPassed:false});
test("three distinct practice days graduate; skipped days do not break the streak", () => {
 let state = nextSentenceState(active(),true,"2026-11-01");
 state = nextSentenceState(state,true,"2026-11-01"); assert.equal(state.days.length,1);
 state = nextSentenceState(state,true,"2026-11-05"); assert.equal(state.status,"active");
 state = nextSentenceState(state,true,"2026-11-20"); assert.equal(state.status,"mastered");
});
test("failed attempt resets streak, same-day repair does not earn a day; mastered failure reopens", () => {
 let state = nextSentenceState(active(),true,"2026-11-01");
 state = nextSentenceState(state,false,"2026-11-02");
 state = nextSentenceState(state,true,"2026-11-02"); assert.equal(state.days.length,0);
 state = nextSentenceState(state,true,"2026-11-03"); assert.equal(state.days.length,1);
 assert.equal(nextSentenceState({...state,status:"mastered"},false,"2026-11-04").status,"active");
});
test("manual removal is not resurrected by automatic success or failure", () => {
 const removed: SentenceReviewState = {...active(),status:"removed"};
 assert.equal(nextSentenceState(removed,true,"2026-11-01"),removed);
 assert.equal(nextSentenceState(removed,false,"2026-11-01"),removed);
});
