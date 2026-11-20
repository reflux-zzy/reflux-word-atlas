export interface LibrarySentence { en: string; zh: string; start: number; end: number }
export interface AudioOccurrence {
  collection: string;
  collectionTitle: string;
  track: string;
  trackTitle: string;
  sentenceIndex: number;
  sentence: LibrarySentence;
  context: LibrarySentence[];
  audio: string;
}
export interface AudioSearchResult {
  total: number;
  matches: AudioOccurrence[];
  variants: string[];
}
