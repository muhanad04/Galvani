// Board → electrical nets → DC operating point / single-frequency AC phasors.
// Uses the tested Galvani 0.6 MIT MNA kernel (physics/linear.mjs). The kernel
// uses peak phasors, while panel source settings and public AC readings are RMS.
import { solveDC, solveAC, SOLVER_LIMITS as LIMITS } from './physics/linear.mjs';
import {THREE_PHASE,TRANSFORMER} from './catalog.mjs';

const PINS = {
  'dc-source': ['p', 'n'], 'ac-source': ['p', 'n'],
  resistor: ['a', 'b'], capacitor: ['a', 'b'], inductor: ['a', 'b'],
  'three-phase-source':['a','b','c'], 'induction-motor':['a','b','c'], transformer:['h1','h2','x1','x2'],
  'relay-coil': ['a','b'], switch: ['a', 'b'], 'load-bank':['a','b'], ground: ['g'], voltmeter: ['p', 'n'],
  ammeter: ['p', 'n'], wattmeter: ['i+', 'i-', 'v+', 'v-'], scope: ['a+', 'a-', 'b+', 'b-'],
};
const SI = {
  resistor: ['R','resistance',1000], capacitor: ['C','capacitance',1e-6],
  inductor: ['L','inductance',0.1],
};
const record = () => Object.create(null);
const acOf = state => state?.mode === 'ac';
const DEFAULT_VOLTMETER_INPUT = 10e6;
function blank(unit, status, rms, reason) { return { value:null, phase:null, unit, status, rms, ...(reason?{reason}:{}) }; }
function wattsBlank(status,rms,reason) {
  return {...blank('W',status,rms,reason),reactive:null,apparent:null,powerFactor:null};
}
function initialReadings(components, rms, status) {
  const out = record();
  if (!Array.isArray(components)) return out;
  for (const c of components) {
    if (!c || typeof c.id !== 'string') continue;
    if (c.type === 'voltmeter' || c.type === 'ammeter') out[c.id] = blank(c.type === 'ammeter' ? 'A' : 'V',status,rms);
    if (c.type === 'wattmeter') out[c.id]=wattsBlank(status,rms);
    if (c.type === 'scope') out[c.id] = {
      ...blank('V', status, rms),
      channels:{ A:blank('V',status,rms), B:blank('V',status,rms) },
    };
  }
  return out;
}
function uf() {
  const parent = [], rank = [];
  const add = () => { const i=parent.length; parent.push(i); rank.push(0); return i; };
  const root = i => { while (parent[i] !== i) { parent[i]=parent[parent[i]]; i=parent[i]; } return i; };
  const join = (a,b) => {
    a=root(a); b=root(b); if (a===b) return;
    if (rank[a]<rank[b]) [a,b]=[b,a];
    parent[b]=a; if (rank[b]===rank[a]) rank[a]++;
  };
  return {add,root,join};
}
const parameter = (c, name, fallback) => c.params && Object.hasOwn(c.params,name) ? c.params[name] : fallback;
function finiteParam(c,k,v,lo,hi) {
  if (typeof v!=='number' || !Number.isFinite(v) || v<lo || v>hi) throw Error(`Check ${c.id}: ${k} must be a finite number between ${lo} and ${hi}.`);
  return v;
}
function polar(magnitude,phase){
  const d=phase%360;
  if(d===0) return [magnitude,0];
  if(d===90||d===-270) return [0,magnitude];
  if(d===180||d===-180) return [-magnitude,0];
  if(d===270||d===-90) return [0,-magnitude];
  const theta=d*Math.PI/180;
  return [magnitude*Math.cos(theta),magnitude*Math.sin(theta)];
}

function run(state, readings) {
  const ac=acOf(state);
  const {components,wires}=state;
  if (state.mode !== 'dc' && state.mode !== 'ac') throw Error('Select DC or AC.');
  if (!Array.isArray(components) || !Array.isArray(wires)) throw Error('This bench is missing its modules or patch leads.');
  if (components.length>LIMITS.parts || wires.length>1024) throw Error('This bench supports up to 256 modules and 1,024 patch leads.');
  if (ac && (typeof state.frequency!=='number' || !Number.isFinite(state.frequency) || state.frequency<LIMITS.minimumFrequencyHz || state.frequency>LIMITS.maximumFrequencyHz)) {
    throw Error('Set the AC frequency between 1 µHz and 1 GHz.');
  }
  const machineIds=new Set(components.filter(c=>c?.type==='induction-motor').map(c=>c.id));
  const threePhaseIds=new Set(components.filter(c=>c?.type==='three-phase-source').map(c=>c.id));
  const motorSources=new Set();
  for(const w of wires){
    const ids=[w?.from?.id,w?.to?.id];
    for(let i=0;i<2;i++)if(machineIds.has(ids[i])){
      if(threePhaseIds.has(ids[1-i]))motorSources.add(ids[1-i]);
      else if(!machineIds.has(ids[1-i]))throw Error('Use the dedicated motor bench to wire the induction motor; its winding model is separate.');
    }
  }
  // A training source serving the dedicated motor is isolated from the AC network.
  // Do not give a plausible but wrong unloaded reading from that specialised model.
  for(const w of wires){
    const a=w?.from?.id,b=w?.to?.id;
    if(a!==b&&(motorSources.has(a)&&!machineIds.has(b)||motorSources.has(b)&&!machineIds.has(a)))
      throw Error('The induction motor and its supply use the dedicated motor bench. Use a separate three-phase supply for other circuits.');
  }
  const metals=uf(), byID=new Map(), patched=new Set(), grounds=[];
  for (const c of components) {
    if (!c || typeof c.id!=='string' || !c.id.trim() || c.id.length>128 || byID.has(c.id)) throw Error('Each module needs a unique ID.');
    if (!Object.hasOwn(PINS,c.type)) throw Error(`Unknown module type: ${c.type}.`);
    const pins=Object.fromEntries(PINS[c.type].map(k=>[k,metals.add()]));
    byID.set(c.id,pins);
    if (c.type==='ground') grounds.push(pins.g);
    if (c.type==='switch') {
      const closed=parameter(c,'closed',false);
      if (typeof closed!=='boolean') throw Error(`Check the open/closed setting of ${c.id}.`);
      if (closed) metals.join(pins.a,pins.b);
    }
  }
  for (const g of grounds.slice(1)) metals.join(grounds[0],g); // All reference jacks are the same electrical net.
  function endpoint(end) {
    const pins=byID.get(end?.id);
    if (!pins || !Object.hasOwn(pins,end.pin)) throw Error('A lead ends at a missing terminal. Remove or reconnect it.');
    return pins[end.pin];
  }
  for (const w of wires) {
    const a=endpoint(w?.from), b=endpoint(w?.to);
    if (a===b) continue; // A lead looped back into the same jack changes no topology.
    metals.join(a,b); patched.add(a); patched.add(b);
  }
  const netOf=p=>metals.root(p);
  // Islands share conductors and can be compared by a voltmeter. Transformer
  // windings link islands magnetically: solved together, still not comparable.
  const islands=uf(), linked=uf(), idx=new Map();
  const node=n=>{ if(!idx.has(n)){idx.set(n,islands.add());linked.add();} return idx.get(n); };
  const partList=[], meterInputs=new Map(), internalIds=new Set(byID.keys());
  let partSerial=0;
  function add(p,energized){
    for(const link of [islands,linked]){
      link.join(node(p.a),node(p.b));
      if(p.kind==='T')link.join(node(p.c),node(p.d));
    }
    if(p.kind==='T')linked.join(node(p.a),node(p.c));
    partList.push({p,energized});
  }
  function nextInternal(){
    let id;
    do{id='__threePhase'+(++partSerial);}while(internalIds.has(id));
    internalIds.add(id);return id;
  }
  for (const c of components) {
    const [k1,k2]=PINS[c.type], pins=byID.get(c.id);
    if(c.type==='three-phase-source'){
      const magnitude=finiteParam(c,'line-to-line RMS voltage',parameter(c,'voltage',THREE_PHASE.voltage),0,THREE_PHASE.maximumVoltage);
      const reverse=parameter(c,'reverseSequence',THREE_PHASE.reverseSequence);
      if(typeof reverse!=='boolean')throw Error(`Check phase order on ${c.id}: reverse phase order must be on or off.`);
      if(!ac||motorSources.has(c.id))continue;
      const phases=['a','b','c'];
      for(let x=0;x<phases.length;x++)for(let y=x+1;y<phases.length;y++){
        if(netOf(pins[phases[x]])!==netOf(pins[phases[y]]))continue;
        const lines=phases[x].toUpperCase()+' and '+phases[y].toUpperCase();
        const e=Error(`${c.id} is shorted between lines ${lines}. Remove the lead or closed switch joining them.`);
        e.diagnostic={code:'shorted-supply',module:c.id};
        throw e;
      }
      // Three floating terminals need just V(A)−V(C) and V(B)−V(C).
      // These are ABC line phasors; no neutral or return is wired to ground.
      const sense=reverse?-1:1, acMag=Math.SQRT2*magnitude;
      for(const [line,phase] of [['a',-30],['b',-90]]){
        add({id:nextInternal(),owner:c.id,a:netOf(pins[line]),b:netOf(pins.c),kind:'V',value:0,acMag,acPhase:sense*phase},true);
      }
      continue;
    }
    if(c.type==='transformer'){
      const read=(key,label)=>finiteParam(c,label,parameter(c,key,TRANSFORMER[key].value),TRANSFORMER[key].min,TRANSFORMER[key].max);
      add({id:c.id,kind:'T',a:netOf(pins.h1),b:netOf(pins.h2),c:netOf(pins.x1),d:netOf(pins.x2),
        ratio:read('ratio','turns ratio'),r1:read('primaryResistance','primary resistance'),r2:read('secondaryResistance','secondary resistance'),
        leak1:read('primaryLeakage','primary leakage inductance'),leak2:read('secondaryLeakage','secondary leakage inductance'),
        magnetizing:read('magnetizingInductance','magnetizing inductance'),core:read('coreResistance','core-loss resistance')},false);
      continue;
    }
    if (!k2 || ['switch','scope','induction-motor'].includes(c.type)) continue;
    const a=netOf(pins[k1]), b=netOf(pins[k2]);
    let p={id:c.id,a,b}, energized=false;
    if (c.type==='voltmeter') {
      const loaded=parameter(c,'loaded',false);
      if (typeof loaded!=='boolean') throw Error(`Check the input mode of ${c.id}.`);
      if (!loaded) continue;
      const input=finiteParam(c,'input resistance',parameter(c,'inputResistance',DEFAULT_VOLTMETER_INPUT),LIMITS.minimumPassiveValue,LIMITS.maximumPassiveValue);
      meterInputs.set(c.id,input);
      // Merely enabling finite input impedance does not load a circuit until
      // both leads are connected. High-impedance (default) meters never load.
      if(!patched.has(pins.p) || !patched.has(pins.n)) continue;
      p.kind='R'; p.value=input;
    } else if(c.type==='load-bank') {
      // Three fixed shunt resistors connected between the same two jacks.
      // All switches open = no admittance, not a zero-ohm branch.
      let conductance=0;
      for (const [index,resistance] of [4400,2200,1100].entries()){
        const key='s'+(index+1), on=parameter(c,key,false);
        if (typeof on!=='boolean') throw Error(`Check the ${key} switch on ${c.id}.`);
        if (on) conductance += 1/resistance;
      }
      if (!conductance) continue;
      p.kind='R'; p.value=1/conductance;
    } else if (c.type==='relay-coil') {
      p.kind='R'; p.value=finiteParam(c,'winding resistance',parameter(c,'resistance',240),0.01,100000);
      if(ac){
        const internal='coil:'+c.id;
        const L=finiteParam(c,'winding inductance',parameter(c,'inductance',0.24),0.000001,100);
        partList.push({p:{id:'coil:'+c.id,a:internal,b,kind:'L',value:L},energized:false});
        for(const link of [islands,linked])link.join(node(internal),node(b));
        p.b=internal;
      }
    } else if (Object.hasOwn(SI,c.type)) {
      const [kind,key,base]=SI[c.type];
      p.kind=kind; p.value=finiteParam(c,key,parameter(c,key,base),LIMITS.minimumPassiveValue,LIMITS.maximumPassiveValue);
      if (!ac && c.type==='capacitor') continue; // Open at DC, no assumed initial charge.
    } else {
      p.kind='V'; p.value=0; p.acMag=0;
      if(c.type==='dc-source') {
        p.value=finiteParam(c,'voltage',parameter(c,'voltage',12),-LIMITS.maximumSourceMagnitude,LIMITS.maximumSourceMagnitude);
        energized=!ac;
      } else if(c.type==='ac-source') {
        p.acMag=Math.SQRT2*finiteParam(c,'RMS voltage',parameter(c,'rms',5),0,LIMITS.maximumSourceMagnitude/Math.SQRT2);
        p.acPhase=finiteParam(c,'phase',parameter(c,'phase',0),-Number.MAX_VALUE,Number.MAX_VALUE);
        energized=ac;
      }
      // Inactive independent source = ideal zero-volt branch. Ammeter and
      // wattmeter current coil also stamp zero-volt branches; pin order sets sign.
    }
    add(p,energized);
  }
  const groups=new Map();
  for(const entry of partList){
    const group=linked.root(idx.get(entry.p.a));
    if(!groups.has(group)) groups.set(group,{parts:[],sources:[]});
    const list=groups.get(group); list.parts.push(entry.p); if(entry.energized) list.sources.push(entry.p);
  }
  const ground=grounds.length?netOf(grounds[0]):undefined;
  const branch=record(), v=new Map(), idealPaths=new Map();
  const groupOf=n=>idx.has(n)?islands.root(idx.get(n)):undefined;
  let liveGroups=0, externalPatch=false;
  for(const [group,{parts,sources}] of groups){
    if(!sources.length) continue; // Never invent a voltage between unreferenced islands.
    liveGroups++;
    const nset=new Set(parts.flatMap(p=>p.kind==='T'?[p.a,p.b,p.c,p.d]:[p.a,p.b]));
    // Voltage differences are physical on a floating source loop. A private
    // gauge at source return affects no measurement. Never compare two independent gauges.
    // Each conductively separate island needs one. Tying them all to node 0 joins
    // islands at a single point, which can carry no current and changes no reading.
    const gauge=new Map();
    for(const n of [...(nset.has(ground)?[ground]:[]),...sources.map(p=>p.b),...nset]){
      const island=islands.root(idx.get(n));
      if(!gauge.has(island))gauge.set(island,n);
    }
    const refs=new Set(gauge.values());
    const name=n=>refs.has(n)?'0':typeof n==='number'?String(n+1):n;
    for(const p of parts){
      if(p.a===p.b && p.kind==='V'){
        const source=sources.includes(p);
        const e=Error(source?`${p.id} is shorted. Remove the lead or closed switch that joins both supply terminals.`:`${p.id} is bypassed by a short. Remove the direct lead or parallel ideal path; its current cannot be determined.`);
        e.diagnostic={code:source?'shorted-supply':'bypassed-ideal-branch',module:p.id};
        throw e;
      }
    }
    const circuit={parts:parts.map(p=>({...p,a:name(p.a),b:name(p.b),...(p.kind==='T'?{c:name(p.c),d:name(p.d)}:{})}))};
    let s;
    try { s=ac?solveAC(circuit,state.frequency):solveDC(circuit); }
    catch(error){
      if(error instanceof Error)for(const p of parts)if(p.owner){
        error.message=error.message.replace(`"${p.id}"`,()=>`"${p.owner}"`);
      }
      throw error;
    }
    for(const n of nset) v.set(n,s.nodes[name(n)]);
    for(const p of parts)if(!p.owner){
      branch[p.id]=s.branches[p.id];
      if(p.kind==='T')branch[p.id+':2']=s.branches[p.id+':2'];
    }
    if(ac) for(const p of parts){
      if(p.kind!=='V') continue;
      // Exact constraints can determine a differential directly: use only
      // sources on its path, not the common mode at either terminal.
      const peak=p.acMag??0, [re,im]=polar(peak,p.acPhase??0);
      if(!idealPaths.has(p.a)) idealPaths.set(p.a,[]);
      if(!idealPaths.has(p.b)) idealPaths.set(p.b,[]);
      idealPaths.get(p.a).push([p.b,re,im,peak]); // V(a) - V(b)
      idealPaths.get(p.b).push([p.a,-re,-im,peak]);
    }
    if (sources.some(s=>Object.values(byID.get(s.owner??s.id)).some(p=>patched.has(p)))) externalPatch=true;
  }
  const units=(x,unit,scale=0)=>{
    if(!ac) return {value:x===0?0:x,unit,phase:null,status:'ok',rms:false};
    const mag=Math.hypot(x.re,x.im), value=mag/Math.SQRT2;
    // Balanced sources and subtractions of high common-mode phasors can
    // leave solver roundoff at a mathematical null. Hide its arbitrary phase,
    // with a relative criterion only: an isolated nV signal still reads nV.
    if(value===0 || mag<=16*Number.EPSILON*scale) return {value:0,unit,phase:null,status:'ok',rms:true};
    const phase=Math.atan2(x.im,x.re)*180/Math.PI;
    return {value,unit,phase:phase||0,status:'ok',rms:true};
  };
  function constrainedVoltage(a,b){
    const pending=[[a,0,0,0]], seen=new Set([a]);
    while(pending.length){
      const [n,re,im,scale]=pending.pop();
      if(n===b) return units({re,im},'V',scale);
      for(const [m,r,i,peak] of idealPaths.get(n)??[]){
        if(seen.has(m)) continue;
        seen.add(m); pending.push([m,re+r,im+i,scale+peak]);
      }
    }
    return null;
  }
  function measure(p1,p2){
    if(!patched.has(p1) || !patched.has(p2)) return blank('V','open',ac,'unpatched');
    const a=netOf(p1), b=netOf(p2);
    // A shorted differential pair reads zero regardless of its net’s reference.
    if(a===b) return units(ac?{re:0,im:0}:0,'V');
    const group=groupOf(a), other=groupOf(b);
    if(!v.has(a) && !v.has(b) && group===other) return blank('V','open',ac,'unenergized');
    if(!v.has(a) || !v.has(b) || group!==other) return blank('V','open',ac,'floating-reference');
    const x=v.get(a),y=v.get(b);
    return ac?(constrainedVoltage(a,b)??units({re:x.re-y.re,im:x.im-y.im},'V',Math.max(Math.hypot(x.re,x.im),Math.hypot(y.re,y.im)))):units(x-y,'V');
  }
  function measurePower(id,pins){
    if(!Object.values(pins).every(p=>patched.has(p))) return wattsBlank('open',ac,'unpatched');
    const voltage=measure(pins['v+'],pins['v-']);
    if(voltage.status!=='ok') return wattsBlank(voltage.status,ac,voltage.reason);
    if(!Object.hasOwn(branch,id)) return wattsBlank('open',ac,'unenergized');
    const current=units(branch[id],'A'), start=wattsBlank('ok',ac);
    if(!ac){
      const watts=voltage.value*current.value;
      return Number.isFinite(watts)?{...start,value:watts||0}:wattsBlank('error',false,'measurement-overflow');
    }
    // S = V_rms × I_rms, P + jQ = S∠(∠V−∠I), equivalent to Vpk·conj(Ipk)/2.
    // Reactive power is positive for an inductive load. PF is signed P/S.
    const apparent=voltage.value*current.value;
    if(!Number.isFinite(apparent)) return wattsBlank('error',true,'measurement-overflow');
    if(apparent===0) return {...start,value:0,apparent:0,reactive:0};
    const [cosine,sine]=polar(1,voltage.phase-current.phase);
    const p=Math.abs(cosine)<=4*Number.EPSILON?0:cosine;
    const q=Math.abs(sine)<=4*Number.EPSILON?0:sine;
    return {...start,value:apparent*p,reactive:apparent*q,apparent,powerFactor:p};
  }
  for (const c of components) {
    const pins=byID.get(c.id);
    if(c.type==='voltmeter') {
      const r=measure(pins.p,pins.n), input=meterInputs.get(c.id);
      const value=input!==undefined&&r.status==='ok'&&Object.hasOwn(branch,c.id)?r.value/input:null;
      const inputCurrent=value===null?null:{value,phase:value===0?null:r.phase,unit:'A',status:'ok',rms:ac};
      readings[c.id]=input===undefined?r:{...r,inputResistance:input,inputCurrent};
    }
    if(c.type==='ammeter') {
      if(!patched.has(pins.p) || !patched.has(pins.n)) readings[c.id]=blank('A','open',ac,'unpatched');
      else readings[c.id]=Object.hasOwn(branch,c.id)?units(branch[c.id],'A'):blank('A','open',ac,'unenergized');
    }
    if(c.type==='wattmeter') readings[c.id]=measurePower(c.id,pins);
    if(c.type==='scope'){
      const A=measure(pins['a+'],pins['a-']),B=measure(pins['b+'],pins['b-']);
      readings[c.id]={...A,channels:{A,B}};
    }
  }
  const supplyHint=!ac&&threePhaseIds.size?'Three-phase supply is inactive in DC. Switch to AC or add a DC supply.':`Place a ${ac?'sine':'DC'} supply to energize this bench.`;
  return {status:'ready',message:!liveGroups?supplyHint:!externalPatch?'Connect the supply to a load or instrument.':ac?'AC steady state. Voltage and current are RMS.':'DC operating point.',readings,solution:{branches:branch,convention:ac?'peak-phasor':'signed-dc'}};
}
export function evaluateBench(state) {
  const ac=acOf(state);
  if(!state?.power) return {status:'off',message:'Power off.',readings:initialReadings(state?.components,ac,'off')};
  try { return run(state,initialReadings(state.components,ac,'open')); }
  catch(error){return {status:'error',message:error.message,readings:initialReadings(state.components,ac,'error'),...(error.diagnostic?{diagnostic:error.diagnostic}:{})};}
}
