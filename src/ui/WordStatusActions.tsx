import { setWordStatus, wordStatus } from "../store/wordStatus";
import { store, useStore } from "../store/store";
import { toast } from "./Toast";

const MANUAL_STATUSES = ["已掌握", "学习中"] as const;

/** Manual controls deliberately exclude the status awarded by contextual spelling. */
export function WordStatusActions({ id, word }: { id: string; word: string }) {
  const status = useStore((state) => wordStatus(state.progress, id));

  function select(value: (typeof MANUAL_STATUSES)[number]) {
    const { retention } = store.get().settings;
    store.progress((progress) => setWordStatus(progress, id, value, Date.now(), retention));
    toast(value === "学习中"
      ? `${word} 已移到学习中，纳入每日复习`
      : `${word} 已标为已掌握`);
  }

  return (
    <div className="entry-progress-actions" role="group" aria-label="调整单词学习状态">
      {MANUAL_STATUSES.map((value) => (
        <button key={value} type="button" className="chip-btn"
          aria-pressed={status === value} disabled={status === value}
          onClick={() => select(value)}>
          {value}
        </button>
      ))}
    </div>
  );
}
