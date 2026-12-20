export interface CourseCue {
  id?: string;
  start: number;
  end: number;
  en: string;
  zh: string;
}
export interface CourseLesson {
  title: string;
  author: string;
  source: string;
  lines: CourseCue[];
  mergeSubtitles?: boolean;
  layoutVersion?: number;
}
export interface CourseTrack {
  id: string;
  title: string;
  studyId: number;
}
export interface CourseCollection {
  id: string;
  title: string;
  tracks: CourseTrack[];
}
export interface CourseUnitIdentity {
  id: string;
  cueIds: string[];
  progressIndex: number;
}
export const MERGE_LIMITS = {
  maxCues: 4,
  maxWords: 25,
  maxSeconds: 15,
  maxGap: 0.6,
} as const;
export const IMPORT_LIMITS = {
  maxTracks: 50,
  maxFile: 200 * 1024 * 1024,
  maxTotal: 1024 * 1024 * 1024,
  audioExtensions: ["mp3", "wav", "m4a", "ogg"] as readonly string[],
} as const;
