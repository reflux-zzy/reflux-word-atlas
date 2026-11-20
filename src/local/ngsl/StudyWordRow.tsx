import { useAtlas, useEntry } from "../../atlas/context";
import type { WordRef } from "../../atlas/types";
import { currentLocation, go, openWord } from "../../lib/router";
import { useStore } from "../../store/store";
import { Illustration } from "../../ui/Illustration";
import { Speak } from "../../ui/Speak";
import { matchesPos } from "./wordSenses";

interface Props {
  word: WordRef;
  rank?: number;
  pos: string[];
  preferredPos?: string;
  known: boolean;
  status: string | null;
  large: boolean;
  onToggleKnown: () => void;
}

export function StudyWordRow({ word, rank, pos, preferredPos, known, status, large, onToggleKnown }: Props) {
  const atlas = useAtlas();
  const accent = useStore((state) => state.settings.accent);
  const defaultMatches = !preferredPos || matchesPos(word.zh.split(/\s+/, 1)[0], preferredPos);
  const { entry, error } = useEntry(defaultMatches ? undefined : word.id);
  const sense = preferredPos && entry?.senses.find(({ pos }) => matchesPos(pos, preferredPos));
  const summary = sense ? `${sense.pos} ${sense.zh}` :
    defaultMatches || entry || error ? word.zh || pos.join(" / ") :
    pos.filter((tag) => matchesPos(tag, preferredPos!)).join(" / ");
  return (
    <li className={[large ? "tile" : "", known || status === "语境已会" ? "is-known" : ""].filter(Boolean).join(" ")}>
      <button className={large ? "ngsl-tile-open" : "ngsl-word"} type="button" onClick={() => {
        if (preferredPos) go({ page: "ngsl", sensePos: preferredPos }, word.id);
        else if (currentLocation().route.page === "ngsl") go({ page: "ngsl" }, word.id);
        else openWord(word.id);
      }}>
        <Illustration key={large ? "full" : "thumb"} className={large ? "" : "ngsl-art"}
          src={atlas.img(word, large ? "full" : "thumb")} word={word.word} topic={word.topic} />
        {large ? (
          <span className="tile-text">
            <strong className="tile-word" lang="en">{word.word}</strong>
            {rank && <small>#{rank}</small>}
            <span className="tile-zh">{summary}</span>
            {word.ipa && <span className="tile-zh ipa">{word.ipa}</span>}
            {status && <span className="tile-zh">{status}</span>}
          </span>
        ) : (
          <>
            <span className="ngsl-word-title">
              <strong lang="en">{word.word}</strong>
              {rank && <small>#{rank}</small>}
            </span>
            {word.ipa && <span className="ngsl-ipa ipa">{word.ipa}</span>}
            <span className="ngsl-meaning">
              {summary}
              {status && <small>{status}</small>}
            </span>
          </>
        )}
      </button>
      <Speak url={atlas.audio(word, accent)} text={word.word} accent={accent} size="sm" />
      <button className="btn btn-ghost ngsl-mark" type="button"
        aria-label={`${known ? "撤销已认识" : "标为已认识"}：${word.word}`} onClick={onToggleKnown}>
        {known ? "撤销" : "认识"}
      </button>
    </li>
  );
}
