import { resolveWord } from "../../lib/wordLookup";
export interface VocabularyText { course: string; text: string; start: number }
export interface VocabularyMetric { count: number; first: number }
/** Counts tokens in subtitle order, not enrollment records. */
export function vocabularyMetrics(units: VocabularyText[], words: string[], aliases: Readonly<Record<string,string>> = {}) {
  const targets = new Map(words.map((w) => [w.toLowerCase(), w]));
  const result = new Map(words.map((w) => [w, { count: 0, first: Infinity }]));
  let position = 0;
  for (const unit of units) {
    for (const word of words.filter((w) => w.includes(" "))) {
      const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\  for (const unit of units) {");
      for (const match of unit.text.matchAll(new RegExp("\\b" + escaped + "\\b", "gi"))) {
        const metric = result.get(word)!; metric.count++;
        metric.first = Math.min(metric.first, position + (unit.text.slice(0, match.index).match(/[a-z]+/gi)?.length ?? 0));
      }
    }
    for (const token of unit.text.toLowerCase().match(/[a-z]+(?:['’][a-z]+)*/g) ?? []) {
      const word = resolveWord(token, targets, aliases);
      if (word) { const metric = result.get(word)!; metric.count++; metric.first = Math.min(metric.first, position); }
      position++;
    }
  }
  return result;
}
