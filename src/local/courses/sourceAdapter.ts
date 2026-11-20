import { coursePolicy } from "./sourcePolicy";
import type { CourseLesson, CourseTrack } from "./model";
import { ensureSubtitleLayout } from "../ngsl/subtitleMigration";
import { bindSentenceIdentities } from "./progressIdentity";

export interface CourseReference {
  collectionId: string;
  trackId: string;
  studyId: number;
  title: string;
  series: string;
  lessonUrl: string;
  audioUrl: string;
}
export function courseReference(
  collectionId: string,
  series: string,
  track: CourseTrack,
  base: string,
): CourseReference {
  const query = new URLSearchParams({
    collection: collectionId,
    track: track.id,
  });
  return {
    collectionId,
    series,
    trackId: track.id,
    studyId: track.studyId,
    title: track.title,
    lessonUrl: base + "local/audio-library/lesson?" + query,
    audioUrl: base + "local/audio-library/media?" + query,
  };
}
export function prepareCourse(
  reference: CourseReference,
  lesson: CourseLesson,
) {
  if (!Array.isArray(lesson.lines) || !lesson.lines.length)
    throw new Error("课程没有可用字幕");
  const policy = coursePolicy(
    reference.collectionId,
    reference.trackId,
    lesson,
  );
  if (!policy.valid) throw new Error("课程字幕和分段不匹配");
  const episode = String(reference.studyId);
  ensureSubtitleLayout(episode, policy.legacy(), policy.sentences);
  return {
    lesson,
    groups: policy.groups,
    sentences: bindSentenceIdentities(episode, policy.sentences),
    extraCards: [...policy.extraCards()],
    linkedReviewBeforeCompletion: policy.linkedReviewBeforeCompletion,
  };
}
export type PreparedCourse = ReturnType<typeof prepareCourse>;
