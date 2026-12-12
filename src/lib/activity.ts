import { dayKey, store } from "../store/store";

const key=()=>"word-atlas:activity:"+store.get().progress.datasetId+":"+dayKey();
interface Activity {pages:Record<string,number>; audio:number; sentences:number; clean:number; spelled:number; practice:number}
export function activity():Activity {
  const empty={pages:{},audio:0,sentences:0,clean:0,spelled:0,practice:0};
  try {return {...empty,...JSON.parse(localStorage.getItem(key())||"{}")}}catch{return empty}
}
export function recordActivity(change:(a:Activity)=>void){
  const a=activity(); change(a);
  try {localStorage.setItem(key(),JSON.stringify(a));} catch { /* Learning can continue without analytics. */ }
}
export function trackPlayback(player:HTMLAudioElement){
  let since:number|undefined;
  function start(){since??=performance.now()}
  function finish(){
    if(since===undefined)return;
    const elapsed=(performance.now()-since)/1000;
    since=undefined;
    recordActivity(a=>a.audio+=elapsed);
  }
  const events=["waiting","pause","seeking","ended","error"];
  player.addEventListener("playing",start);
  events.forEach(e=>player.addEventListener(e,finish));
  return ()=>{finish();player.removeEventListener("playing",start);events.forEach(e=>player.removeEventListener(e,finish))};
}
