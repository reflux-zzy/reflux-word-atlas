export function SpellingSlots({ target, shown, pending, input, onChange, label, maxLength }: {
  target: string;
  shown: string;
  pending?: { correct: boolean };
  input: React.RefObject<HTMLInputElement | null>;
  onChange: (value: string) => void;
  label?: string;
  maxLength: number;
}) {
  return (
    <div className="spelling-field">
      <div className="slots" aria-hidden="true" onClick={() => input.current?.focus()}>
        {Array.from(target.padEnd(shown.length)).map((ch, i) => {
          const typed = shown[i];
          const ok = typed !== undefined && typed.toLowerCase() === ch.toLowerCase();
          return (
            <span key={i} className={`slot ${ch === " " && i < target.length && (!typed || typed === " ") ? "slot-space" : ""} ${typed !== undefined ? (pending ? (ok ? "is-ok" : "is-bad") : "is-filled") : ""} ${!pending && i === shown.length ? "is-caret" : ""}`}>
              {pending && !pending.correct ? ch : typed ?? ""}
            </span>
          );
        })}
      </div>
      <input
        ref={input}
        className="spell-input"
        value={shown}
        onChange={(e) => !pending && onChange(e.target.value)}
        maxLength={maxLength}
        autoFocus
        autoCapitalize="off"
        autoCorrect="off"
        autoComplete="off"
        spellCheck={false}
        enterKeyHint="done"
        aria-label={label ?? `拼写，${target.length} 个字符`}
        readOnly={!!pending}
      />
    </div>
  );
}
