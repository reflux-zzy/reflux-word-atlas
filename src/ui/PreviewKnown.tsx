import { setManualKnown } from "../store/wordStatus";
import { store, type Progress } from "../store/store";
import { previewStatus } from "../store/wordRegistry";
import { toast } from "./Toast";

export function PreviewKnown({progress,id,term,disabled,onMark}:{
  progress:Progress; id:string; term:string; disabled:boolean; onMark:()=>void;
}) {
  const manual=progress.ngslKnown.includes(id);
  const status=previewStatus(progress,id);
  if(!manual && (status==="已掌握" || status==="语境已会")) {
    return <small className="muted">{status}</small>;
  }
  const label=manual?"撤销认识":"认识";
  return <button type="button" className="chip-btn preview-known" aria-label={label+" "+term}
    disabled={disabled} title={manual?"恢复标记前的学习状态":"所有材料共享，不计入今日作答"}
    onClick={()=>{
      if(!manual) onMark();
      store.progress(p=>setManualKnown(p,[id],!manual));
      toast(manual ? "已撤销认识 · "+term : term+" 已标记认识，可在显示已学词后撤销。");
    }}>{label}</button>;
}
