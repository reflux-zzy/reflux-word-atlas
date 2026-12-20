import { SentenceText, sentences } from "./SentenceText";
import type { Accent } from "../atlas/types";
import { previewAudioUrl, type PreviewAudioClip } from "../features/reading/readingPreview";
import { Speak } from "./Speak";

export function PreviewOriginalSentence({ sentence, clip, accent, contextAction }: {
  sentence: string;
  clip?: PreviewAudioClip;
  accent: Accent;
  contextAction?: React.ReactNode;
}) {
  const sentenceClip = clip?.paragraphText ? undefined : clip;
  const paragraphPlayback = clip && (clip.paragraphText || sentences(sentence).length > 1) && <Speak url={previewAudioUrl(clip)} range={clip}
    text={clip.paragraphText || sentence} accent={accent} size="sm" label="整段原声" />;
  return <div className="reading-original">
    <div className="reading-original-header">
      <p className="reading-kicker">原句</p>

    </div>
    <p lang="en"><SentenceText text={sentence} clip={sentenceClip}/></p>
    {(contextAction || paragraphPlayback) && <div className="reading-dictionaries">{paragraphPlayback}{contextAction}</div>}
  </div>;
}
