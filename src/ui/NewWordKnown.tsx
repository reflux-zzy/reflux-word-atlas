import { stopAudio } from "../lib/audio";
import { go } from "../lib/router";
import { store, useStore } from "../store/store";
import { setManualKnown } from "../store/wordStatus";
import { toast } from "./Toast";

export function NewWordKnown({ id }: { id: string }) {
  const session = useStore(s => s.progress.session);
  if (!session || session.readingUnit || session.pending || session.graded[id] ||
      session.index !== (session.furthestIndex ?? session.index) || !session.newIds.includes(id)) return null;
  return <button type="button" className="btn btn-ghost" onClick={() => {
    if (store.get().progress.session !== session) return;
    stopAudio();
    store.progress(p => setManualKnown(p, [id], true));
    if (!store.get().progress.session) go({ page: "today" }, null, true);
    toast("已标为认识，跳过本词，不占新词额度");
  }}>认识</button>;
}
