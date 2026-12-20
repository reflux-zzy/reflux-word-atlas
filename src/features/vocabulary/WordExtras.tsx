import { LocalDictionary } from "../dictionary/LocalDictionary";
import { useEffect, useState } from "react";
import type { Entry } from "../../atlas/types";
import index from "../../data/ngsl-index.json";
import formsData from "../../data/ngsl-forms.json";

const ranks = new Map(index.rows.map(({ id, rank }) => [id, rank]));
const forms: Readonly<Record<string, string[]>> = formsData;

export const ngslRank = (id: string) => ranks.get(id);
export const ngslLitCount = (cards: object) => Object.keys(cards).filter((id) => ranks.has(id)).length;

const nounUsage: Readonly<Record<string, string>> = {
  "an individual human being": "可数 · 复数 people（正式语境也用 persons）",
  "a grammatical category distinguishing speakers, listeners, and others": "可数",
  "Thin material used for writing, printing, or wrapping.": "不可数",
  "A publication containing news, usually printed on large sheets.": "可数 · 复数 papers",
  "An academic article or a written examination.": "可数 · 复数 papers",
  "The clear liquid people drink and plants need to grow.": "通常不可数",
  "A drink made from roasted beans, or the beans and powder.": "通常不可数 · 表示一杯时可数",
  "A bird kept for its eggs or meat.": "可数 · 复数 chickens",
  "Meat from a chicken, eaten as food.": "不可数",
  "Facts or details about someone or something": "不可数",
  "suggestions about what someone should do in a particular situation": "不可数",
  "knowledge or skill gained by doing things": "不可数",
  "something that happens to you or that you do": "可数 · 复数 experiences",
  "A part of a building separated by walls and doors.": "可数 · 复数 rooms",
  "Available space or opportunity for something.": "不可数",
  "a food made from flour and water, usually baked": "通常不可数",
  "a rounded object laid by female birds and some other animals": "可数 · 复数 eggs",
  "a female reproductive cell that can develop after fertilisation": "可数 · 复数 eggs",
  "A room where food is prepared and cooked": "可数 · 复数 kitchens",
};

export const countability = (pos: string, definition: string) =>
  pos === "n." ? nounUsage[definition] : undefined;

const verbLabels = ["第三人称单数", "现在分词", "过去式", "过去分词"];
const verifiedVerbs: Readonly<Record<string, string[]>> = {
  eat: ["eats", "eating", "ate", "eaten"],
  say: ["says", "saying", "said", "said"],
  take: ["takes", "taking", "took", "taken"],
  make: ["makes", "making", "made", "made"],
  get: ["gets", "getting", "got", "got / gotten（美式）"],
  see: ["sees", "seeing", "saw", "seen"],
  put: ["puts", "putting", "put", "put"],
  buy: ["buys", "buying", "bought", "bought"],
  drink: ["drinks", "drinking", "drank", "drunk"],
};

const degrees: Readonly<Record<string, [string, string]>> = {
  good: ["better", "best"],
  bad: ["worse", "worst"],
};

const formLabels = [
  ["VBZ", "v.", "第三人称单数"],
  ["VBP", "v.", "其他现在时"],
  ["VBG", "v.", "现在分词"],
  ["VBD", "v.", "过去式"],
  ["VBN", "v.", "过去分词"],
  ["NNS", "n.", "名词复数"],
  ["JJR", "adj.", "形容词比较级"],
  ["JJS", "adj.", "形容词最高级"],
  ["RBR", "adv.", "副词比较级"],
  ["RBS", "adv.", "副词最高级"],
] as const;
type InflectionTable = Readonly<Record<string, Partial<Record<typeof formLabels[number][0], string[]>>>>;

export function WordForms({ entry }: { entry: Entry }) {
  const [table, setTable] = useState<InflectionTable>();
  useEffect(() => {
    let active = true;
    void import("../../data/english-inflections.json").then((data) => {
      if (active) setTable(data.default as InflectionTable);
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  const word = entry.w.toLowerCase();
  const variants = forms[word];
  const parts = new Set(entry.senses.map(({ pos }) => pos));
  const verb = parts.has("v.") ? verifiedVerbs[word] : undefined;
  const degree = parts.has("adj.") ? degrees[word] : undefined;
  const nouns = entry.senses.filter(({ pos }) => pos === "n.");
  const uncountable = nouns.length > 0 && nouns.every(({ en }) => countability("n.", en) === "不可数");
  const known = table?.[word];
  const labeled: [string, string][] = [];
  if (verb) verb.forEach((form, i) => labeled.push([verbLabels[i], form]));
  if (degree) labeled.push(["形容词比较级", degree[0]], ["形容词最高级", degree[1]]);
  for (const [tag, pos, label] of formLabels) {
    if (!parts.has(pos) || (pos === "v." && verb) || (pos === "adj." && degree) || (tag === "NNS" && uncountable)) continue;
    const spellings = known?.[tag];
    if (spellings?.length) labeled.push([label, spellings.join(" / ")]);
  }
  if (!labeled.length && !variants?.length) return null;
  return (
    <section className="block">
      <h3 className="eyebrow">词形</h3>
      {labeled.length > 0 && (
        <dl className="word-forms">
          <div><dt>原形</dt><dd lang="en">{entry.w}</dd></div>
          {labeled.map(([label, form]) => <div key={label}><dt>{label}</dt><dd lang="en">{form}</dd></div>)}
        </dl>
      )}
      {!labeled.length && !!variants?.length && <p lang="en">{variants.join(" · ")}</p>}
    </section>
  );
}

export function WordLinks({ word }: { word: string }) {
  const query = encodeURIComponent(word);
  return (
    <nav className="word-extra-links" aria-label="词汇参考">
      <a href={`https://youglish.com/pronounce/${query}/english`} target="_blank" rel="noreferrer">在视频里听</a>
      <a href={`https://dictionary.cambridge.org/dictionary/english/${encodeURIComponent(word.replaceAll(" ", "-"))}`} target="_blank" rel="noreferrer">剑桥词典</a>
      <a href={`https://forvo.com/word/${encodeURIComponent(word.replaceAll(" ", "_"))}/#en`} target="_blank" rel="noreferrer">真人发音</a>
      <LocalDictionary word={word} />
    </nav>
  );
}
