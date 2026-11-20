import { normalize } from "./text";
import forms from "../local/ngsl/ngsl-forms.json";

const cache = new WeakMap<object, Map<string, string>>();

/** Exact words take precedence; ambiguous inflections never silently select a meaning. */
export function resolveWord<T>(text: string, words: ReadonlyMap<string, T>, wordmap: Readonly<Record<string, string>> = {}): T | undefined {
  const key = normalize(text);
  const exact = words.get(key) ?? words.get(wordmap[key] ?? "");
  if (exact) return exact;
  let aliases = cache.get(words);
  if (!aliases) {
    aliases = new Map();
    const ambiguous = new Set<string>();
    for (const [headword, variants] of Object.entries(forms)) {
      if (!words.has(headword)) continue;
      for (const variant of variants) {
        const alias = normalize(variant);
        if (aliases.has(alias) && aliases.get(alias) !== headword) ambiguous.add(alias);
        else aliases.set(alias, headword);
      }
    }
    for (const alias of ambiguous) aliases.delete(alias);
    cache.set(words, aliases);
  }
  return words.get(aliases.get(key) ?? "");
}
