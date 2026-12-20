import { acceptsSentence } from "../lib/spelling";
import { hashSeed, shuffle } from "../lib/text";
import type { Progress, ActiveSession, Settings } from "./store";
import type { VocabularyItem } from "../features/vocabulary/vocabulary";
import type { PreviewAudioClip } from "../features/reading/readingPreview";
import type { Atlas } from "../atlas/types";
import { buildSession, gradePersonal, gradeFor } from "./session";

export type ContextQuestion = {
  mode?: "spell" | "listen";
  choices?: string[];
  term: string;
  sentence: string;
  prompt: string;
  meaning: string;
  course?: string;
  index?: number;
  unit?: string;
  range?: {start:number; end:number};
  clip?: PreviewAudioClip;
};

export const canonical = (value:string) => value.trim().toLowerCase().replaceAll("’","'").replace(/\s+/g," ");

export function cloze(sentence:string, term:string) {
  const key = canonical(term);
  if (!/^[a-z]+(?:[' -][a-z]+)*$/.test(key) || typeof sentence !== "string") return;
  const pattern = new RegExp("(?<![\\p{L}\\p{N}'’_-])"+key.replaceAll("'", "['’]").replaceAll(" ","\\s+")+"(?![\\p{L}\\p{N}'’_-])","giu");
  const prompt = sentence.replace(pattern, "______");
  if (prompt !== sentence && /[a-z]/i.test(prompt)) return prompt;
}

export function questionsFor(atlas:Atlas,p:Progress,ids:string[],groups:ReadonlyMap<string,VocabularyItem[]>) {
  const excluded = new Set(p.excludedClozeTerms);
  const questions = new Map<string,ContextQuestion>();
  const reading = new Map<string,NonNullable<Progress["readingSources"]>[string][]>();
  for (const row of Object.values(p.readingSources ?? {})) {
    const rows = reading.get(row.id) ?? [];
    rows.push(row);
    reading.set(row.id,rows);
  }
  for (const id of new Set(ids)) {
    const ref = atlas.byId.get(id);
    const item = p.personal?.[id];
    const term = ref?.word ?? item?.term;
    if (!term || excluded.has(canonical(term))) continue;
    const meaning = ref?.zh ?? item?.meaning ?? "";
    for (const row of groups.get(id) ?? []) {
      const prompt = cloze(row.sentence,term);
      if (!prompt) continue;
      const {sentence,course,index,start,end} = row;
      const range = Number.isFinite(start) && Number.isFinite(end) && start>=0 && end>start ? {start,end} : undefined;
      questions.set(id,{term,meaning,sentence,prompt,course,index,range});
      break;
    }
    if (!questions.has(id)) {
      for (const row of reading.get(id) ?? []) {
        const prompt = cloze(row.sentence,term);
        if (!prompt) continue;
        questions.set(id,{term,meaning,prompt,sentence:row.sentence,unit:row.unit,clip:row.audio});
        break;
      }
    }
    if (!questions.has(id) && item?.sentence) {
      const prompt = cloze(item.sentence,term);
      if (prompt) questions.set(id,{term,meaning,prompt,sentence:item.sentence});
    }
    if (questions.size >= 10) break;
  }
  return questions;
}

export function submitPersonal(p:Progress,s:ActiveSession,value:string,ms:number,hinted:boolean,retention:number) {
  const id = s.steps[s.index]?.id;
  const q = s.contexts?.[id];
  if (!q || p.session !== s || s.pending) return p;
  const correct = acceptsSentence(value, q.term);
  const next = gradePersonal(p,id,gradeFor(q.mode === "listen" ? "listen" : "spell",correct,ms,hinted),retention);
  const pending = {correct,value};
  return {...next,session:{...next.session!,draft:undefined,pending,answers:{...s.answers,[s.index]:pending}}};
}

function listeningChoices(term: string, atlas: Atlas, progress: Progress, seed: number) {
  const key = canonical(term);
  const candidates = new Set<string>();
  const add = (word: string) => {
    const other = canonical(word);
    if (other !== key && other.split(" ").length === key.split(" ").length &&
        Math.abs(other.length - key.length) <= 3 && /^[a-z][a-z '-]*$/.test(other)) candidates.add(other);
  };
  for (const item of Object.values(progress.personal ?? {})) add(item.term);
  for (let i = 0; i < atlas.words.length && candidates.size < 32; i++)
    add(atlas.words[(seed + i) % atlas.words.length].word);
  if (candidates.size < 3) return;
  return shuffle([key, ...shuffle([...candidates], seed).slice(0, 3)], seed + 1);
}

// Choose once per round. Persist the prompts alongside the other steps so
// resuming a draft never changes the exercise or generates an extra grade.
export function mixContexts(session:ActiveSession, atlas:Atlas, progress:Progress,
  sources:ReadonlyMap<string,VocabularyItem[]>, spell = true) {
  const eligible = session.reviewIds.filter(id => {
    const card = progress.personal?.[id]?.card ?? progress.cards[id];
    if (!card || card.due > session.started) return false;
    const roll = hashSeed(session.id + ":" + id) % 100;
    return progress.personal?.[id] ? spell && roll < 35 : roll < 25;
  });
  const questions = questionsFor(atlas,progress,eligible,sources);
  for (const id of session.reviewIds) {
    const item = progress.personal?.[id];
    if (!item?.card || item.paused || item.card.due > session.started || questions.has(id)) continue;
    const roll = hashSeed(session.id + ":" + id) % 100;
    if (roll >= 60 && roll < 85) {
      const choices = listeningChoices(item.term, atlas, progress, hashSeed(id + session.id));
      if (choices) {
        questions.set(id, { mode: "listen", term: item.term, meaning: item.meaning, prompt: "", sentence: "", choices });
        continue;
      }
    }
    if (roll >= 85 || !spell || !item.meaning.trim() || canonical(item.meaning).includes(canonical(item.term))) continue;
    questions.set(id, { mode: "spell", term: item.term, meaning: item.meaning, prompt: item.meaning, sentence: "" });
  }
  return questions.size ? {...session,contexts:Object.fromEntries(questions)} : session;
}

export function buildMixedSession(atlas:Atlas, progress:Progress, settings:Settings,
  sources:ReadonlyMap<string,VocabularyItem[]>, options?:Parameters<typeof buildSession>[3]) {
  return mixContexts(buildSession(atlas,progress,settings,options),atlas,progress,sources,settings.spell);
}
