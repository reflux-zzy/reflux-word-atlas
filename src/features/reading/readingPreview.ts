import { audioLibraryTrackPath } from "../courses/audioLibrary";

export const materialTypes = {
  book: "小说",
  movie: "电影",
  series: "电视剧",
  video: "视频",
  audio: "音频课程",
} as const;

type AudioRange = { start: number; end: number };

export interface PreviewAudioTrack {
  collection: string;
  track: string;
  ranges: (AudioRange | null)[];
}

export type PreviewAudioClip = Omit<PreviewAudioTrack, "ranges"> & AudioRange & { paragraphText?: string };

export function previewAudioClip(audio: PreviewAudioTrack | undefined, paragraph: number | undefined): PreviewAudioClip | undefined {
  if (!audio || paragraph === undefined) return;
  const range = audio.ranges[paragraph];
  if (range) return { collection: audio.collection, track: audio.track, ...range };
}

export function previewOccurrenceClip(audio: PreviewAudioTrack | undefined, paragraphs: readonly string[] | undefined,
  occurrence: PreviewOccurrence | undefined): PreviewAudioClip | undefined {
  if (!occurrence) return;
  const clip = previewAudioClip(audio, occurrence.paragraph);
  if (!clip) return;
  if (occurrence.audioRange) return { ...clip, ...occurrence.audioRange };
  const paragraphText = paragraphs?.[occurrence.paragraph];
  return paragraphText && paragraphText !== occurrence.sentence ? { ...clip, paragraphText } : clip;
}

export const previewAudioUrl = ({ collection, track }: PreviewAudioClip) =>
  import.meta.env.BASE_URL + audioLibraryTrackPath("media", collection, track);

export type PreviewOccurrence = { paragraph: number; sentence: string; audioRange?: AudioRange };

export interface PreviewPassage {
  occurrence: PreviewOccurrence;
  explanation: string;
  translation?: string;
}

export interface PreviewWord {
  term: string;
  meaning: string;
  hint?: string;
  location?: string;
  dictionary?: string;
  ipa?: string;
  occurrence?: PreviewOccurrence;
}

export interface ReadingPreview {
  id: string;
  type: keyof typeof materialTypes;
  work: string;
  unit: string;
  intro?: string;
  source: { label: string; url?: string; coverage: string };
  words: PreviewWord[];
  paragraphs?: string[];
  passages?: PreviewPassage[];
  audio?: PreviewAudioTrack;
}

export type ReadingPreviewSummary = Pick<ReadingPreview, "id" | "type" | "work" | "unit"> & { wordCount: number; audioRef?: { collectionId:string; trackId:string } | null };

export const isReadingPreviewId = (value: string) =>
  value.length <= 100 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);

export const termKey = (term: string) => term.trim().toLowerCase().replaceAll("’", "'").replace(/\s+/g, " ");
export const safeLookupTerm = /^[a-z][a-z0-9 .’'\-]{0,79}$/i;
