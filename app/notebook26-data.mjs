/** Versioned measurement records. Board files and simple CSV are separate formats. */
import {parseState,renderFile} from './model.mjs';
import {CATALOG} from './catalog.mjs';
import {GALVANI_BUILD} from './version.mjs';
export {GALVANI_BUILD};

export const CAPTURE_LIMIT=80;
export const NOTEBOOK_LIMIT=8_000_000;
export const NOTEBOOK_FORMAT='project-galvani-notebook';
// v1 treats producer as optional row metadata. Older readers can open the
// measurements but discard this metadata if they save the file again.
const VERSION=1;
const TYPES=new Set(['voltmeter','ammeter','wattmeter','scope']);
const finite=Number.isFinite;
const fail=msg=>{throw Error(msg)};
const endpoint=p=>p.id+'.'+p.pin;
const leadEnds=w=>[endpoint(w.from),endpoint(w.to)].sort();
const safeTime=t=>typeof t==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(t)&&finite(Date.parse(t));
const runFormat=t=>typeof t==='string'&&/^[0-9a-f]{32}$/.test(t);
export function newRunID(){
  return Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('');
}
export function benchRevisionKey(board){
  return JSON.stringify([
    board.mode,board.mode==='ac'?board.frequency:null,
    board.components.map(p=>[p.id,p.type,Object.entries(p.params??{}).sort()]).sort((a,b)=>a[0].localeCompare(b[0])),
    board.wires.map(leadEnds).sort(),
    Object.entries(board.motorRun??{}).sort()
  ]);
}
export function bindingsFor(board){
  const links=new Map(), groupBy=new Map(), parts=new Map(board.components.map(p=>[p.id,p]));
  const join=(a,b)=>{if(!links.has(a))links.set(a,[]);links.get(a).push(b)};
  for(const w of board.wires){
    const [a,b]=leadEnds(w);join(a,b);join(b,a);
  }
  for(const a of links.keys()){
    if(groupBy.has(a))continue;
    const pool=[a],seen=new Set(pool);
    for(let i=0;i<pool.length;i++)for(const b of links.get(pool[i]))if(!seen.has(b)){seen.add(b);pool.push(b);}
    pool.sort();for(const p of pool)groupBy.set(p,pool);
  }
  return (instrument,channel)=>{
    const part=parts.get(instrument);
    if(!part||!TYPES.has(part.type))return null;
    const pins=CATALOG[part.type].pins.map(p=>p.id)
      .filter(p=>part.type!=='scope'||p.startsWith(channel.toLowerCase()));
    return pins.map(p=>[p,groupBy.get(instrument+'.'+p)??[instrument+'.'+p]]);
  };
}
export const readingKey=r=>JSON.stringify([r.instrument,r.channel,r.mode,r.frequency,r.unit,r.binding??null]);
export const sameRun=(a,b)=>!!a?.run&&a.run===b?.run;
function describeSignal(part,channel,mode){
  if(part.type==='wattmeter')return {
    P:'W',...(mode==='ac'?{Q:'var',S:'VA',PF:''}:{})
  }[channel];
  if(part.type==='scope'&&(channel==='A'||channel==='B'))return 'V';
  if(channel!=='')return undefined;
  return {voltmeter:'V',ammeter:'A'}[part.type];
}
const BUILD_ID=/^(?=.{1,80}$)\d{1,4}\.\d{1,4}\.\d{1,4}(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const MODEL_ID=/^[a-z0-9][a-z0-9-]{0,63}$/;
function archivedProducer(info){
  if(!info||typeof info!=='object'||Array.isArray(info))return null;
  const {build,model}=info;
  const validBuild=typeof build==='string'&&BUILD_ID.test(build);
  const validModel=typeof model==='string'&&MODEL_ID.test(model);
  return validBuild||validModel?{...(validBuild?{build}:{}),...(validModel?{model}:{})}:null;
}
export function readingProducer(result){
  const convention=result?.solution?.convention;
  // Only describe an engine when the producing result identified it. Old
  // measurements are parsed separately and never enter this live path.
  const model=convention==='signed-dc'?'dc-linear-mna':convention==='peak-phasor'?'ac-linear-phasor-mna':null;
  return {build:GALVANI_BUILD,...(model?{model}:{})};
}
export function captureObservation({n,run,revision,name,board,rows,at=new Date().toISOString()}){
  const bind=bindingsFor(board);
  return {n,run,revision,name,at,board:{...structuredClone(board),power:false},
    rows:rows.map(r=>({...r,binding:bind(r.instrument,r.channel)}))};
}
export function measuredSeries(samples,run){
  const series=new Map();
  for(const s of samples)if(s.run===run)for(const r of s.rows){
    const key=readingKey(r);let info=series.get(key);
    if(!info){info={key,row:r,count:0,revisions:new Set()};series.set(key,info);}
    info.count++;info.revisions.add(s.revision);
  }
  return [...series.values()];
}
export function measuredPoints(samples,run,xKey,yKey){
  if(!run||!xKey||!yKey)return {points:[],missing:0};
  const points=[];let missing=0;
  for(const s of samples)if(s.run===run){
    const x=s.rows.find(r=>readingKey(r)===xKey),y=s.rows.find(r=>readingKey(r)===yKey);
    if(x&&y&&finite(x.value)&&finite(y.value))points.push({capture:s.n,x:x.value,y:y.value});
    else missing++;
  }
  return {points,missing};
}
export function notebookJSON(samples,view){
  return JSON.stringify({format:NOTEBOOK_FORMAT,version:VERSION,view,captures:samples.map(s=>({
    ...s,rows:s.rows.map(({binding,...r})=>r)
  }))})+'\n';
}
export function parseNotebook(text){
  if(typeof text!=='string'||text.length>NOTEBOOK_LIMIT)fail('This notebook is too large.');
  let data;try{data=JSON.parse(text)}catch{fail('This does not look like a Galvani notebook file.')}
  if(data?.format!==NOTEBOOK_FORMAT||data.version!==VERSION)fail('Choose a Galvani notebook file. Bench files open in File → Open bench.');
  if(!Array.isArray(data.captures)||data.captures.length>CAPTURE_LIMIT)fail('Invalid capture list.');
  const revisions=new Map();let last=0;
  const captures=data.captures.map(s=>{
    if(!s||!Number.isSafeInteger(s.n)||s.n<=last||s.n>CAPTURE_LIMIT||
      !runFormat(s.run)||!Number.isSafeInteger(s.revision)||s.revision<1||s.revision>CAPTURE_LIMIT||
      typeof s.name!=='string'||!s.name||s.name.length>80||!safeTime(s.at)||
      !Array.isArray(s.rows)||!s.rows.length||s.rows.length>64*4)fail('A capture contains invalid information.');
    last=s.n;
    const board=parseState(s.board);
    const settings=benchRevisionKey(board),rev=s.run+':'+s.revision;
    if(revisions.has(rev)&&revisions.get(rev)!==settings)fail('A setup number refers to more than one electrical arrangement.');
    revisions.set(rev,settings);
    const parts=new Map(board.components.map(p=>[p.id,p])),seen=new Set();
    const rows=s.rows.map(r=>{
      const part=parts.get(r?.instrument),key=JSON.stringify([r?.instrument,r?.channel]);
      const mode=board.mode==='dc'?'DC':part?.type==='wattmeter'?'AC power':'AC RMS';
      if(!part||typeof r.channel!=='string'||seen.has(key)||
        !TYPES.has(part.type)||!finite(r.value)||r.unit!==describeSignal(part,r.channel,board.mode)||
        typeof r.unit!=='string'||r.mode!==mode||r.frequency!==(board.mode==='ac'?board.frequency:null)||
        !(r.phase===null||(mode==='AC RMS'&&finite(r.phase)&&Math.abs(r.phase)<=180))||
        r.inputResistance!==(part.type==='voltmeter'&&part.params.loaded?part.params.inputResistance:null))fail('A notebook reading is missing or has incompatible units or settings.');
      seen.add(key);
      const producer=archivedProducer(r.producer);
      return {instrument:r.instrument,channel:r.channel,mode:r.mode,frequency:r.frequency,value:r.value,
        unit:r.unit,phase:r.phase,inputResistance:r.inputResistance,...(producer?{producer}:{})};
    });
    return captureObservation({n:s.n,run:s.run,revision:s.revision,name:s.name,at:s.at,board,rows});
  });
  const view=data.view&&typeof data.view==='object'&&!Array.isArray(data.view)?data.view:{};
  const selected=captures.find(s=>s.n===view.capture)??captures.at(-1);
  const allowed=measuredSeries(captures,selected?.run);
  const axis=v=>typeof v==='string'&&allowed.some(s=>s.key===v)?v:'';
  return {captures,view:{capture:selected?.n??null,x:axis(view.x),y:axis(view.y)}};
}
export function observationBench(s){return renderFile(s.board);}
