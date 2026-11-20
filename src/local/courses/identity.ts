/** Source IDs exclude text and ordering, so edits and regrouping do not rename cues. */
export interface SourceCue {
  id?: string;
  start: number;
  end: number;
}
export function identifyCues<T extends SourceCue>(
  cues: readonly T[],
): (T & { id: string })[] {
  const used = new Set(cues.flatMap((cue) => (cue.id ? [cue.id] : [])));
  if (used.size !== cues.filter((cue) => cue.id).length)
    throw new Error("字幕 ID 重复，无法安全关联学习记录");
  const duplicates = new Map<string, number>();
  return cues.map((cue) => {
    if (cue.id) return { ...cue, id: cue.id };
    const base = `cue-${Math.round(cue.start * 1000)}-${Math.round(cue.end * 1000)}`;
    let ordinal = duplicates.get(base) ?? 0;
    let id = `${base}-${ordinal}`;
    while (used.has(id)) id = `${base}-${++ordinal}`;
    duplicates.set(base, ordinal + 1);
    used.add(id);
    return { ...cue, id };
  });
}
export const unitId = (cueIds: readonly string[]) =>
  "unit:" + JSON.stringify(cueIds);
export const sentenceIndex = (
  sentence: { progressIndex?: number },
  fallback: number,
) => sentence.progressIndex ?? fallback;
