import { normalizeSpelling } from "../dictation/ethanSpelling";

export interface RevisionTrial {
  value: string;
  candidate?: string;
  correcting: boolean;
  discarded: ReadonlySet<string>;
}
export const emptyRevisionTrial = (): RevisionTrial => ({ value: "", correcting: false, discarded: new Set() });
export const REVISION_RULE = "默认关闭。开启后，同一词位打出至少与答案等长的错误拼写并删改，累计两种不同的错误拼写，自动转为学习中并加入整句复习。连续退格只算一次；重复同一拼写、普通前缀输入和输入法组合过程不重复计数。此规则只是推测，可能把手滑识别为需要复习。";

/** Observe discarded full-length candidates, not individual backspace presses. */
export function observeRevision(previous: RevisionTrial, raw: string, target: string): RevisionTrial {
  const value = normalizeSpelling(raw);
  if (value === previous.value) return previous;
  const next = { ...previous, value, discarded: new Set(previous.discarded) };
  const appending = value.startsWith(previous.value) && value.length > previous.value.length;
  if (!appending) {
    if (previous.candidate && !previous.correcting) next.discarded.add(previous.candidate);
    next.candidate = undefined;
    next.correcting = true;
  }
  // While deleting, shorter variants of the same attempt are not new candidates.
  if (appending || value.length >= previous.value.length) {
    next.correcting = false;
    next.candidate = value.length >= target.length && value !== target ? value : undefined;
  }
  return next;
}
