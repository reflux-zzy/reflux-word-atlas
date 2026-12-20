import { useEffect, useRef } from "react";
import { recordActivity } from "../lib/activity";
import { hashSeed } from "../lib/text";
import type { ReactNode, Ref, HTMLAttributes } from "react";
import { READING_FONT, loadReadingPreferences, saveStudyValue, studyKeys } from "../features/courses/studyStorage";

export const initialReadingSize = () => loadReadingPreferences().fontSize;
export function ReaderSize({ size, change }: { size: number; change: (size: number) => void }) {
  return <label className="reading-size">字号 <input aria-label="阅读字号" type="range"
    min={READING_FONT.min} max={READING_FONT.max} step={READING_FONT.step} value={size}
    onChange={event => {
      const next = Number(event.target.value);
      change(next);
      saveStudyValue(studyKeys.readingSize, next);
    }} />{size}</label>;
}

export function Reader({ root, size, children, source, material, positionKey }: {
  material?:string; positionKey?:string;
  root?: Ref<HTMLDivElement>; size?: number; children: ReactNode; source?: boolean;
}) {
  const own=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const element=own.current;
    if(!material || !element || !("IntersectionObserver" in window))return;
    const visible=new Map<Element,number>();
    const observer=new IntersectionObserver(entries=>{
      for(const entry of entries) {
        if(entry.intersectionRatio>=.5 || entry.intersectionRect.height>innerHeight*.65) visible.set(entry.target,Date.now());
        else visible.delete(entry.target);
      }
    },{threshold:[0,.25,.5,.75,1]});
    element.querySelectorAll(".reading-sentence").forEach(row=>observer.observe(row));
    let last=-1;
    const timer=window.setInterval(()=>{
      if(document.hidden||document.querySelector('[role="dialog"]')){for(const row of visible.keys())visible.set(row,Date.now());return;}
      const ready=[...visible].filter(([,since])=>Date.now()-since>=2000);
      if(ready.length){
        recordActivity(a=>{
          for(const [row] of ready){
            const text=row.getAttribute("data-reading-text")??"";
            const key=material+":"+row.getAttribute("data-reading-id")+":"+hashSeed(text);
            a.pages[key]=text.match(/[a-z]+(?:['’-][a-z]+)*/gi)?.length??0;
            visible.set(row,Infinity);
          }
        });
      }
      if(positionKey && visible.size){
        const first=[...visible.keys()].sort((a,b)=>a.getBoundingClientRect().top-b.getBoundingClientRect().top)[0];
        const i=Number(first.getAttribute("data-reading-id"));
        if(last!==i){ last=i; try{localStorage.setItem(positionKey,String(i))}catch{} }
      }
    },500);
    return ()=>{observer.disconnect();window.clearInterval(timer)};
  },[material,positionKey]);
  return <div ref={node=>{own.current=node;if(typeof root==="function")root(node);else if(root)root.current=node;}} className={"ethan-reading course-reading" + (source ? " reading-source-text" : "")}
    style={{fontSize: size}}>{children}</div>;
}

export function ReaderRow({ actions, children, rowRef, className = "", ...props }:
  HTMLAttributes<HTMLDivElement> & { actions?: ReactNode; rowRef?: Ref<HTMLDivElement> }) {
  return <div ref={rowRef} className={"reading-sentence" + className} {...props}>
    {actions && <div className="reading-sentence-actions">{actions}</div>}
    {children}
  </div>;
}

export function ReaderTools({marks,onMarks,translated,toggle,available=true}:{marks:boolean;onMarks:(value:boolean)=>void;translated:boolean;toggle:()=>void;available?:boolean}){
 return <><label><input type="checkbox" checked={marks} onChange={e=>{onMarks(e.target.checked);saveStudyValue(studyKeys.readingMarks,e.target.checked)}}/> 学习标记</label>
 {available && <button className="chip-btn" type="button" aria-pressed={translated} onClick={toggle}>{translated?"隐藏中文":"显示中文"}</button>}</>
}
