import { LocalDictionary } from "../features/dictionary/LocalDictionary";
import { WordLinks } from "../features/vocabulary/WordExtras";
import { EudicLookup } from "./EudicLookup";
import { WordSources } from "./WordSources";

type Props =
  | { mode: "entry" | "personal"; id: string; term: string }
  | { mode: "sources"; id: string }
  | { mode: "dictionary"; term: string };

// Mount only when the answer may be shown. Preview-only terms can lack a word ID.
export function WordCardExtras(props: Props) {
  return (
    <>
      {"id" in props && <WordSources id={props.id} />}
      {props.mode === "entry" && <WordLinks word={props.term} />}
      {props.mode === "personal" && <EudicLookup term={props.term} />}
      {props.mode === "dictionary" && <LocalDictionary key={props.term} word={props.term} />}
    </>
  );
}
