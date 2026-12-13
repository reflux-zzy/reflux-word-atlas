import { spellingDiff } from "../lib/spellingDiff";

export function SpellingSlots({ target, shown, pending, input, onChange, label, maxLength }: {
  target: string;
  shown: string;
  pending?: { correct: boolean };
  input: React.RefObject<HTMLInputElement | null>;
  onChange: (value: string) => void;
  label?: string;
  maxLength: number;
}) {
  if (pending) {
    const compare = !pending.correct && !!shown;
    const visible = (ch: string) => ch === " " ? "␣" : ch;
    return (
      <div className="slots spell-result" aria-label={target}>
        {spellingDiff(compare ? shown : target, target).map(({ typed, expected }, i) => {
          const error = typed !== expected;
          const state = pending.correct ? "is-ok" : error ? "is-bad" : "";
          return (
            <span key={i} className="spell-column">
              <span className={`slot ${state} ${!error && expected === " " ? "slot-space" : ""}`}>
                {error ? <s>{visible(typed) || "–"}</s> : expected}
              </span>
              {error && <strong>{!expected ? "多写" : !typed ? "漏 " + visible(expected) : "↓ " + visible(expected)}</strong>}
            </span>
          );
        })}
      </div>
    );
  }
  return (
    <div className="spelling-field">
      <div className="slots" aria-hidden="true" onClick={() => input.current?.focus()}>
        {Array.from(target.padEnd(shown.length)).map((ch, i) => {
          const typed = shown[i];
          return (
            <span key={i} className={`slot ${ch === " " && i < target.length && (!typed || typed === " ") ? "slot-space" : ""} ${typed !== undefined ? "is-filled" : ""} ${i === shown.length ? "is-caret" : ""}`}>
              {typed ?? ""}
            </span>
          );
        })}
      </div>
      <input
        ref={input}
        className="spell-input"
        value={shown}
        onChange={(e) => onChange(e.target.value)}
        maxLength={maxLength}
        autoFocus
        autoCapitalize="off"
        autoCorrect="off"
        autoComplete="off"
        spellCheck={false}
        enterKeyHint="done"
        aria-label={label ?? `拼写，${target.length} 个字符`}
      />
    </div>
  );
}
