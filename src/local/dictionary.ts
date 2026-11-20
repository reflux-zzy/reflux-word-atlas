/** Shared entry format. Provider adapters normalize their source into this shape. */
export interface DictionaryEntry {
  ipa: string;
  usIpa: string;
  partsOfSpeech: string[];
  senses: { definitions: string[]; translations: string[]; examples: string[]; illustrations?: string[] }[];
  examples: string[];
  illustrations?: string[];
}

export interface DictionaryProvider {
  id: string;
  label: string;
  lookup: (word: string, signal: AbortSignal) => Promise<DictionaryEntry | null>;
}

export const localDictionary: DictionaryProvider = {
  id: "longman",
  label: "本地朗文",
  async lookup(word, signal) {
    const params = new URLSearchParams({ word });
    const response = await fetch(import.meta.env.BASE_URL + "local/ethan-dictionary?" + params, { signal });
    return response.ok ? response.json() : null;
  },
};
