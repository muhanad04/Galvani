/** Scientific sweep files are records of simulations, not commands or bench files. */
import {parseState} from './model.mjs';
import {GALVANI_BUILD} from './notebook26-data.mjs';

export const SWEEP_ARCHIVE_FORMAT='project-galvani-sweep';
export const SWEEP_ARCHIVE_VERSION=1;
export const SWEEP_ARCHIVE_LIMIT=8_000_000;
export const SWEEP_CSV_HEADER='sample_index,parameter_key,parameter_quantity,parameter_unit,parameter_value_si,trace_key,trace_quantity,trace_unit,value_si,status,reason,producing_build,created_at_utc';

const MAX_POINTS=201;
const MAX_TRACES=8;
const STATUS=new Set(['ok','open','overrange','error']);
const finite=Number.isFinite;
const fail=s=>{throw new Error(s)};
const isObject=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
const validText=(v,limit)=>typeof v==='string'&&v.length<=limit;
const text=(v,limit,name,empty=false)=>validText(v,limit)&&(empty||v.trim())?v:fail('Invalid sweep '+name+'.');
const csvCell=value=>{
  if(value==null)return '';
  if(typeof value==='number')return Object.is(value,-0)?'-0':String(value);
  const guarded=/^[\t\r\n]|^[\s\uFEFF]*[=+\-@]/.test(value)?"'"+value:value;
  return '"'+guarded.replaceAll('"','""')+'"';
};
const provenanceFor=board=>({
  kind:'simulated',
  method:'independent-steady-state-solves',
  model:board.mode==='ac'?'single-frequency-ac-phasor':'dc-operating-point',
  calibration:'not-applicable-to-simulation',
  uncertainty:'not-estimated',
  observations:'fixed-output',
  replay:'explicit-new-run',
});
function descriptor(v){
  if(!isObject(v))fail('Invalid sweep quantity descriptor.');
  return {
    key:text(v.key,128,'quantity key'),
    label:text(v.label,240,'quantity label'),
    unit:text(v.unit,24,'quantity unit',true)
  };
}
function utcDate(v){
  if(v==null)return null;
  if(!validText(v,30)||!finite(Date.parse(v))||new Date(v).toISOString()!==v)fail('Invalid sweep UTC timestamp.');
  return v;
}
function resultBuild(v,isArchive){
  if(v===undefined&&!isArchive)return GALVANI_BUILD;
  if(v==null)return null;
  if(!validText(v,80)||!/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.+-]+)?$/.test(v))fail('Invalid producing build.');
  return v;
}
function records(iterable,isArchive){
  if(Array.isArray(iterable)&&iterable.length<=MAX_POINTS)return iterable;
  if(!isArchive&&!Array.isArray(iterable)&&typeof iterable?.[Symbol.iterator]==='function'){
    const list=[];
    for(const item of iterable){
      if(list.length>=MAX_POINTS)fail('A sweep can include at most '+MAX_POINTS+' samples.');
      list.push(item);
    }
    return list;
  }
  fail('Invalid sweep samples.');
}
function configFor(v,parameter,traces){
  if(!isObject(v)||!finite(v.start)||!finite(v.stop)||!(v.start<v.stop)||
     !Number.isSafeInteger(v.count)||v.count<2||v.count>MAX_POINTS||
     !['linear','log'].includes(v.spacing)||(v.spacing==='log'&&v.start<=0)||
     v.parameterKey!==parameter.key||!Array.isArray(v.traceKeys)||
     v.traceKeys.length!==traces.length||!traces.every((trace,i)=>trace.key===v.traceKeys[i]))
    fail('Invalid sweep configuration.');
  return {parameterKey:v.parameterKey,traceKeys:[...v.traceKeys],start:v.start,stop:v.stop,count:v.count,spacing:v.spacing};
}
function normalizedResult(result,isArchive=false){
  if(!isObject(result))fail('Invalid sweep data.');
  const {board:rawBoard}=result;
  const board=parseState(rawBoard);
  const parameter=descriptor(result.parameter);
  if(!Array.isArray(result.traces)||result.traces.length<1||result.traces.length>MAX_TRACES)fail('Invalid sweep traces.');
  const traces=result.traces.map(descriptor);
  if(new Set(traces.map(t=>t.key)).size!==traces.length)fail('Sweep trace keys must be unique.');
  const config=configFor(result.config,parameter,traces);
  const samples=records(result.points,isArchive);
  if(samples.length!==config.count)fail('The sweep sample count does not match the recorded configuration.');
  let previous=-Infinity;
  const points=samples.map(sample=>{
    if(!isObject(sample)||!finite(sample.x)||sample.x<=previous||
      !Array.isArray(sample.readings)||sample.readings.length!==traces.length)fail('Invalid sweep sample or reading count.');
    previous=sample.x;
    const readings=sample.readings.map(reading=>{
      if(!isObject(reading)||!STATUS.has(reading.status)||
        (reading.status==='ok'?!finite(reading.value):reading.value!==null))fail('A sweep row has an incompatible value or status.');
      const reason=reading.reason==null?null:text(reading.reason,640,'reading reason',true);
      return {value:reading.value,status:reading.status,reason};
    });
    return {x:sample.x,readings};
  });
  const matches=(x,want)=>x===want||Math.abs(x-want)<=8*Number.EPSILON*Math.max(Math.abs(x),Math.abs(want));
  if(!matches(points[0].x,config.start)||!matches(points.at(-1).x,config.stop))fail('The sweep endpoints do not match the recorded configuration.');
  const provenance=provenanceFor(board);
  if(isArchive&&(!isObject(result.provenance)||
    Object.entries(provenance).some(([key,value])=>result.provenance[key]!==value)))fail('The sweep provenance is missing or is not a supported simulation record.');
  return {build:resultBuild(result.build,isArchive),createdAt:utcDate(result.createdAt),
    provenance,board,parameter,traces,config,points};
}

/** One row per trace per sample; failed readings have a blank numeric cell. */
export function sweepCSV29(result){
  const {build,createdAt,parameter,traces,points}=normalizedResult(result);
  const lines=[SWEEP_CSV_HEADER];
  // Phase inputs are in native degrees on the bench; the CSV's SI coordinate is radians.
  const phase=parameter.unit==='°',unit=phase?'rad':parameter.unit||'1';
  for(const [index,sample] of points.entries())for(const [i,reading] of sample.readings.entries()){
    const trace=traces[i];
    lines.push([index+1,parameter.key,parameter.label,unit,phase?sample.x*(Math.PI/180):sample.x,trace.key,trace.label,
      trace.unit||'1',reading.value,reading.status,reading.reason,build,createdAt].map(csvCell).join(','));
  }
  return lines.join('\r\n')+'\r\n';
}
/** Save displayed results and the information needed for a deliberate new run.
 * This format never represents hardware data or a calibrated error bound.
 */
export function sweepJSON29(result){
  const sweep=normalizedResult(result);
  return JSON.stringify({format:SWEEP_ARCHIVE_FORMAT,version:SWEEP_ARCHIVE_VERSION,...sweep},null,2)+'\n';
}
/** Read a historical exhibit, without invoking the solver or changing the producing build.
 * A consumer can offer a separate, explicit rerun from archive.board + archive.config.
 */
export function parseSweepJSON29(text){
  if(typeof text!=='string'||text.length>SWEEP_ARCHIVE_LIMIT)fail('The sweep archive is too large or is not a text file.');
  let data;try{data=JSON.parse(text)}catch{fail('Not a valid Galvani sweep archive.')}
  if(data?.format!==SWEEP_ARCHIVE_FORMAT||data.version!==SWEEP_ARCHIVE_VERSION)fail('Choose a supported Galvani sweep archive, not a bench or notebook file.');
  return normalizedResult(data,true);
}
