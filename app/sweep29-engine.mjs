// Circuit parameter sweeps: the same DC/AC solver runs on an isolated copy for every point.
import {CATALOG} from './catalog.mjs';
import {evaluateBench} from './engine.mjs';
import {isDedicatedMotorBench} from './motor22-board.mjs';
import {SOLVER_LIMITS as LIMITS} from './physics/linear.mjs';

export const SWEEP_LIMITS_29=Object.freeze({minPoints:2,maxPoints:201,maxTraces:8});
const fail=message=>{throw new Error(message);};
const FREQ_MIN=.01,FREQ_MAX=10_000_000; // Saved board/toolbar limits, not the less restrictive kernel.
const modeOf=b=>b?.mode==='ac'?'ac':b?.mode==='dc'?'dc':null;
const mounting=b=>Array.isArray(b?.components);
const unresolved=(status,reason)=>({value:null,status,reason});
const resolved=value=>({value:value===0?0:value,status:'ok',reason:null});

function motorSources(board){
 const motors=new Set(board.components.filter(p=>p?.type==='induction-motor').map(p=>p.id));
 const sources=new Set(board.components.filter(p=>p?.type==='three-phase-source').map(p=>p.id));
 const used=new Set();
 for(const w of board.wires??[]){
   const a=w?.from?.id,b=w?.to?.id;
   if(motors.has(a)&&sources.has(b))used.add(b);
   if(motors.has(b)&&sources.has(a))used.add(a);
 }
 return used;
}

// Catalogue bounds/steps are in inspector units; results and control values are stored
// SI, except phase angle (degrees is the underlying phasor parameter convention).
const SI_UNIT={'µF':'F','mH':'H','MΩ':'Ω',': 1':'1'};
function solverBounds(type,key){
 if(type==='dc-source'&&key==='voltage')return [-LIMITS.maximumSourceMagnitude,LIMITS.maximumSourceMagnitude];
 if(type==='ac-source'&&key==='rms')return [0,LIMITS.maximumSourceMagnitude/Math.SQRT2];
 if(type==='ac-source'&&key==='phase')return [-360,360];
 if(['resistor','capacitor','inductor','voltmeter'].includes(type))
   return [LIMITS.minimumPassiveValue,LIMITS.maximumPassiveValue];
 // Relay and three-phase supply have already stricter fully specified catalogue bounds.
 return [-Infinity,Infinity];
}
function canSweep(part,field,mode,motorSupplyIds){
 const type=part.type,key=field.key;
 if(type==='dc-source')return mode==='dc';
 if(type==='ac-source'||type==='capacitor'||type==='inductor')return mode==='ac';
 if(type==='three-phase-source')return mode==='ac'&&!motorSupplyIds.has(part.id);
 if(type==='transformer')return mode==='ac';
 if(type==='relay-coil'&&key==='inductance')return mode==='ac';
 if(type==='voltmeter')return part.params?.loaded===true;
 return type==='resistor'||type==='relay-coil';
}

export function listParameters29(board){
 const mode=modeOf(board);
 if(!mode||!mounting(board)||board.components.some(p=>!p)||isDedicatedMotorBench(board))return [];
 const reserved=motorSources(board),parameters=[];
 if(mode==='ac')parameters.push({key:'frequency',label:'AC frequency',unit:'Hz',value:board.frequency,min:FREQ_MIN,max:FREQ_MAX});
 for(const part of board.components){
   const spec=Object.hasOwn(CATALOG,part.type)?CATALOG[part.type]:null;
   if(!spec)continue;
   for(const field of spec.fields){
     if(field.type!=='number'||!canSweep(part,field,mode,reserved))continue;
     const scale=field.scale??1,[lo,hi]=solverBounds(part.type,field.key);
     const min=Math.max(lo,field.min==null?-Infinity:Number((field.min*scale).toPrecision(15)));
     const max=Math.min(hi,field.max==null? Infinity:Number((field.max*scale).toPrecision(15)));
     if(!Number.isFinite(min)||!Number.isFinite(max)||min>=max)continue;
     parameters.push({key:part.id+'.'+field.key,label:part.id+' · '+field.label,
       unit:SI_UNIT[field.unit]??field.unit,value:part.params?.[field.key]??spec.defaults[field.key],min,max});
   }
 }
 return parameters;
}

const describe=(key,label,unit,part,channel=null)=>({key,label,unit,part,channel});
function availableTraces(board){
 const mode=modeOf(board);
 if(!mode||!mounting(board)||board.components.some(p=>!p)||isDedicatedMotorBench(board))return [];
 const descriptors=[],meters=[],rms=mode==='ac'?' RMS':'';
 for(const p of board.components){
   if(p.type==='voltmeter')descriptors.push(describe(p.id+'.V',p.id+' · Voltage'+rms,'V',p.id));
   if(p.type==='ammeter')descriptors.push(describe(p.id+'.I',p.id+' · Current'+rms,'A',p.id));
   if(p.type==='wattmeter'){
     descriptors.push(describe(p.id+'.P',p.id+' · Signed active power','W',p.id));
     meters.push(p.id);
   }
   if(p.type==='scope')for(const k of ['A','B'])
     descriptors.push(describe(p.id+'.'+k,p.id+' · Channel '+k+rms,'V',p.id,k));
 }
 if(meters.length===2){
   descriptors.push({...describe('sum-watts','Signed sum: '+meters.join(' + '),'W',null),operands:meters});
 }
 return descriptors;
}
const describePublic=({key,label,unit})=>({key,label,unit});
export function listTraces29(board){return availableTraces(board).map(describePublic);}

function readOne(result,part,channel=null){
 const d=result.readings?.[part],r=channel?d?.channels?.[channel]:d;
 if(r?.status==='ok'&&Number.isFinite(r.value))return resolved(r.value);
 if(r?.status==='error'||result.status==='error')return unresolved('error',r?.reason||result.message||'Circuit could not be solved.');
 if(r?.status==='overrange')return unresolved('overrange',r.reason||'Instrument is over range.');
 if(r?.status==='ok')return unresolved('error','The circuit returned a non-finite measurement.');
 return unresolved('open',r?.reason||'Unresolved measurement.');
}
function readTrace(result,trace){
 if(!trace.operands)return readOne(result,trace.part,trace.channel);
 // Keep the signed algebraic total. Neumaier compensation avoids cancellation
 // swallowing a small powered load when other meters have opposed large readings.
 let sum=0,correction=0;
 for(const id of trace.operands){
   const r=readOne(result,id);
   if(r.status!=='ok')return unresolved(r.status,id+': '+r.reason);
   const combined=sum+r.value;
   correction+=Math.abs(sum)>=Math.abs(r.value)?(sum-combined)+r.value:(r.value-combined)+sum;
   sum=combined;
 }
 const total=sum+correction;
 return Number.isFinite(total)?resolved(total):unresolved('error','Signed wattmeter sum exceeds numerical range.');
}

function sequence({start,stop,count,spacing}){
 const a=spacing==='log'?Math.log(start):start,b=spacing==='log'?Math.log(stop):stop;
 const xs=Array.from({length:count},(_,i)=>{
   if(i===0)return start;
   if(i===count-1)return stop;
   const x=a+(b-a)*(i/(count-1));
   return spacing==='log'?Math.exp(x):x;
 });
 if(xs.some((x,i)=>!Number.isFinite(x)||(i>0&&x<=xs[i-1])))
   fail('The sweep points cannot be separated at numerical precision. Use a wider range or fewer points.');
 return xs;
}
function freezeTree(obj,seen=new WeakSet()){
 if(!obj||typeof obj!=='object'||seen.has(obj))return obj;
 seen.add(obj);
 for(const value of Object.values(obj))freezeTree(value,seen);
 return Object.freeze(obj);
}
export function prepareSweep29(board,options={}){
 if(!modeOf(board)||!mounting(board)||!Array.isArray(board.wires))fail('Open a DC or AC patchboard before preparing a sweep.');
 if(board.components.some(p=>!p||typeof p.id!=='string'))fail('The board contains unusable equipment. Reopen a valid patchboard.');
 if(board.components.length>64||board.wires.length>160)fail('Sweeps support a maximum of 64 components and 160 leads.');
 if(isDedicatedMotorBench(board))fail('Parameter Sweep does not run the dedicated motor bench. Use Motor bench controls.');
 const {parameterKey,traceKeys,start,stop,count,spacing}=options??{};
 const parameter=listParameters29(board).find(p=>p.key===parameterKey);
 if(!parameter)fail('Select a numerical parameter available in this board’s analysis mode.');
 if(!Array.isArray(traceKeys)||traceKeys.length<1||traceKeys.length>SWEEP_LIMITS_29.maxTraces||
    new Set(traceKeys).size!==traceKeys.length)
   fail('Select 1 to '+SWEEP_LIMITS_29.maxTraces+' different measurements.');
 const traceOptions=availableTraces(board),descriptors=traceKeys.map(key=>traceOptions.find(t=>key===t.key));
 if(descriptors.some(t=>!t))fail('A selected measurement is no longer mounted on the board.');
 if(spacing!=='linear'&&spacing!=='log')fail('Choose linear or logarithmic spacing.');
 if(!Number.isInteger(count)||count<SWEEP_LIMITS_29.minPoints||count>SWEEP_LIMITS_29.maxPoints)
   fail('Choose '+SWEEP_LIMITS_29.minPoints+'–'+SWEEP_LIMITS_29.maxPoints+' sweep points.');
 if(!Number.isFinite(start)||!Number.isFinite(stop)||start<parameter.min||stop>parameter.max||start>=stop)
   fail('Choose an increasing range from '+parameter.min+' to '+parameter.max+' '+parameter.unit+'.');
 if(spacing==='log'&&start<=0)fail('Logarithmic spacing requires a positive start and stop.');
 const config=freezeTree({parameterKey,traceKeys:[...traceKeys],start,stop,count,spacing});
 const xs=sequence(config),snapshot=freezeTree({...structuredClone(board),power:false});
 const initialized={...snapshot,power:true};
 const onBoard=parameterKey==='frequency',separator=parameterKey.lastIndexOf('.');
 const id=parameterKey.slice(0,separator),field=parameterKey.slice(separator+1);
 function* produce(){
   for(const x of xs){
     const model=onBoard?{...initialized,frequency:x}:{...initialized,
       components:initialized.components.map(p=>p.id===id?{...p,params:{...p.params,[field]:x}}:p)};
     const result=evaluateBench(model);
     yield {x,readings:descriptors.map(t=>readTrace(result,t))};
   }
 }
 return {parameter,traces:descriptors.map(describePublic),config,points:produce(),board:snapshot};
}
