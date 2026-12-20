import { Bookmark } from "lucide-react";
import { store,useStore } from "../store/store";
import { wordStatuses } from "../store/session";
import { hashSeed } from "../lib/text";
import { loadReadingPreferences } from "../features/courses/studyStorage";
import type { ReadingPreview } from "../features/reading/readingPreview";
import { ReaderTools } from "./Reader";
import { SentenceText } from "./SentenceText";
import { Reader, ReaderRow, ReaderSize, initialReadingSize } from "./Reader";
import { useEffect, useRef, useState } from "react";
import { previewAudioClip, type PreviewAudioTrack } from "../features/reading/readingPreview";

export function ReadingText({
  chapter,
  paragraphs,
  focus,
  sentence,
  adjustable = false,
  audio,
  offset = 0,
}: {
  chapter?:ReadingPreview;
  paragraphs: readonly string[];
  focus?: number;
  sentence?: string;
  adjustable?: boolean;
  audio?: PreviewAudioTrack;
  offset?: number;
}) {
  const [size, setSize] = useState(initialReadingSize);
  const progress=useStore(s=>s.progress);
  const [marks,setMarks]=useState(()=>loadReadingPreferences().showMarks);
  const [translated,toggle]=useState(false);
  const material=chapter?"book-"+hashSeed(chapter.id):undefined;
  const positionKey=material?"word-atlas:position:"+progress.datasetId+":"+material:undefined;
  const [resume]=useState(()=>{try{return positionKey?Number(localStorage.getItem(positionKey)):0}catch{return 0}});
  const rows=useRef<HTMLDivElement>(null);
  const [jump,setJump]=useState<number>();
  const marked=new Set([...wordStatuses(progress)].filter(([,s])=>s==="学习中").map(([id])=>id));
  const keys=paragraphs.map((text,i)=>i+"-"+hashSeed(text));
  const saved=material?progress.courseBookmarks[material]??[]:[];
  const translations=chapter?.passages?.filter(p=>p.translation)??[];
  const goTo=(i:number)=>{
    setJump(i);
    rows.current?.querySelectorAll(".reading-sentence")[i]?.scrollIntoView({block:"center"});
  };
  const target = useRef<HTMLDivElement>(null);
  useEffect(() => {
    target.current?.scrollIntoView({ block: "nearest" });
  }, [focus]);
  useEffect(()=>{if(focus===undefined&&resume>0&&resume<paragraphs.length)goTo(resume)},[resume]);

  return (
    <>
      {adjustable && <div className="reader-controls">
        <ReaderSize size={size} change={setSize} />
        <ReaderTools marks={marks} onMarks={setMarks} translated={translated} toggle={()=>toggle(v=>!v)} available={!!translations.length}/>
        <details><summary>收藏 · {saved.length}</summary>
        {!saved.length && <small>点击段落旁的书签即可收藏。</small>}
        {paragraphs.map((text,i)=>saved.includes(keys[i]) && <button key={i} className="scene-word" onClick={()=>goTo(i)}>第 {i+1} 段 · {text.slice(0,48)}</button>)}</details>
      </div>}
      <Reader root={rows} material={material} positionKey={positionKey} source size={adjustable ? size : undefined}>
        {paragraphs.map((text, index) => {
          const active = index === focus;
          const clip = previewAudioClip(audio, index + offset);
          return (
            <ReaderRow
              key={index} data-reading-text={text} data-reading-id={index} className={jump===index?" reading-jump":""}
              rowRef={active ? target : undefined}
            >
              <p lang="en">
                <SentenceText
                  text={text} learningIds={marks?marked:undefined}
                  highlight={active ? sentence : undefined}
                  clip={clip}
                  number={index + offset + 1}
                />
                {material && <button type="button" className="reader-save" aria-label={"收藏第 "+(index+1)+" 段"} aria-pressed={saved.includes(keys[index])} onClick={()=>store.progress(p=>{
                  const prev=p.courseBookmarks[material]??[],key=keys[index];
                  return {...p,courseBookmarks:{...p.courseBookmarks,[material]:prev.includes(key)?prev.filter(x=>x!==key):[...prev,key]}};
                })}><Bookmark size={15} fill={saved.includes(keys[index])?"currentColor":"none"}/></button>}
              </p>
              {translated && translations.filter(p=>p.occurrence.paragraph===index).map((p,i)=><p key={i} className="ethan-translation" lang="zh">{p.translation}</p>)}
            </ReaderRow>
          );
        })}
      </Reader>
    </>
  );
}
