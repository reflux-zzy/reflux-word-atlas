import { useEffect, useState } from "react";
import { stopAudio } from "../../lib/audio";
import { openWord } from "../../lib/router";
import { useStore } from "../../store/store";
import { Speak } from "../../ui/Speak";

export function SceneListening({ sceneId, lines, wordIds }: {
  sceneId: string;
  lines: readonly string[];
  wordIds: ReadonlyMap<string, string>;
}) {
  const [showText, setShowText] = useState(false);
  const audioBase = `${import.meta.env.BASE_URL}scene-audio/${sceneId}`;
  const accent = useStore((state) => state.settings.accent);
  useEffect(() => () => stopAudio(), []);

  return (
    <section className="panel scene-listening" aria-label="场景听力">
      <h2>先听场景</h2>
      <div className="scene-listening-actions">
        <Speak url={`${audioBase}/full.mp3`} text={lines.join(" ")} accent={accent} label="播放整段" />
        <button type="button" className="btn btn-ghost" aria-expanded={showText}
          onClick={() => setShowText((shown) => !shown)}>
          {showText ? "隐藏原文" : "显示原文"}
        </button>
      </div>
      {showText && <ol className="scene-transcript">
        {lines.map((line, i) => (
          <li key={line}>
            <span className="eyebrow" aria-label={i % 2 ? "说话人 B" : "说话人 A"}>{i % 2 ? "B" : "A"}</span>
            <p lang="en">{line.split(/([a-zA-Z]+(?:'[a-zA-Z]+)?)/).map((part, j) => {
              const id = wordIds.get(part.toLowerCase());
              return id ? (
                <button type="button" className="scene-word" onClick={() => { stopAudio(); openWord(id); }} key={j}>{part}</button>
              ) : part;
            })}</p>
            <Speak url={`${audioBase}/${i + 1}.mp3`} text={line} accent={accent} label={`第 ${i + 1} 句`} size="sm" />
          </li>
        ))}
      </ol>}
    </section>
  );
}
