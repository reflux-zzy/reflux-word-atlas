export interface LibrarySentence { en: string; zh: string; start: number; end: number }

export const isAudioLibraryId = (value: unknown): value is string =>
  typeof value === "string" && /^[a-z0-9][a-z0-9_-]{0,79}$/i.test(value);

export function audioLibraryTrackPath(kind: "media" | "lesson", collection: string, track: string) {
  return `local/audio-library/${kind}?` + new URLSearchParams({ collection, track });
}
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
