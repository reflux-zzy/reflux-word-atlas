export function PreviewModes({deep,change,disabled,course=false}:{
  deep:boolean; change:(value:boolean)=>void; disabled?:boolean; course?:boolean;
}) {
  return <div className="prep-modes" role="group" aria-label="预习方式">
    <button type="button" className={"chip-btn"+(!deep?" is-on":"")} aria-pressed={!deep} disabled={disabled} onClick={()=>change(false)}>快速预习</button>
    <button type="button" className={"chip-btn"+(deep?" is-on":"")} aria-pressed={deep} disabled={disabled} onClick={()=>change(true)}>AI 精读</button>
    <small className="muted">{deep ? (course?"整集":"本章")+" · 语境词义与搭配" : (course?"跟随进度":"按正文顺序")+" · 本地提词"}</small>
  </div>;
}
