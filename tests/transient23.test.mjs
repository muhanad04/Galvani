import test from 'node:test';
import assert from 'node:assert/strict';
import {runStepTransient} from '../app/transient23.mjs';
import {STEP_BOARDS} from '../app/step23-fixtures.mjs';
import {parseState,parseFile,renderFile} from '../app/model.mjs';

const mod=(id,type,params={})=>({id,type,x:0,y:0,params,rotation:0});
const end=s=>{const i=s.indexOf('.');return {id:s.slice(0,i),pin:s.slice(i+1)}};
const wires=pairs=>pairs.map(([a,b],i)=>({id:'W'+(i+1),from:end(a),to:end(b)}));
const R=mod('R1','resistor',{resistance:1000}),C=mod('C1','capacitor',{capacitance:1e-5});
const source=mod('V1','dc-source',{voltage:10}),scope=mod('OSC1','scope'),ground=mod('GND1','ground');
const empty={mode:'dc',frequency:50,power:true,name:'Transient test'};
const base=[['V1.p','R1.a'],['OSC1.b+','V1.p'],['OSC1.b-','V1.n'],['OSC1.a-','V1.n']];
const rcPairs=[...base,['R1.b','C1.a'],['C1.a','OSC1.a+'],['C1.b','V1.n'],['GND1.g','V1.n']];
const rc={...empty,components:[source,R,C,scope,ground],wires:wires(rcPairs)};
const near=(actual,want,tol)=>assert.ok(Math.abs(actual-want)<=tol,`${actual} vs ${want} ± ${tol}`);
test('actual board shape and saved file cycle: RC step follows exponential, scope B stays at supply',()=>{
  const s={...parseFile(renderFile(parseState(rc))),power:true};
  const run=runStepTransient(s,{durationS:.05,sampleCount:501});
  assert.deepEqual(run.samples[0],{timeS:0,aV:0,bV:0});
  assert.deepEqual(run.channels,{a:true,b:true});
  assert.equal(run.scopeId,'OSC1');
  assert.equal(run.samples.length,501);
  for(const line of run.samples.slice(1)){
    near(line.aV,10*(-Math.expm1(-line.timeS/.01)),.006);
    near(line.bV,10,1e-11);
  }
  near(run.samples[100].aV,6.3212,.006);
});
test('RL: resistor voltage measures independent exponential current; missing channel stays null',()=>{
  const R=mod('R1','resistor',{resistance:120}),L=mod('L1','inductor',{inductance:.6});
  const s={...empty,components:[R,L,scope,source],wires:wires([
    ['V1.p','R1.a'],['R1.b','L1.a'],['L1.b','V1.n'],
    ['OSC1.a+','R1.a'],['OSC1.a-','R1.b']
  ])};
  const run=runStepTransient(s,{durationS:.025,sampleCount:501});
  for(const line of run.samples){
    near(line.aV,10*(-Math.expm1(-line.timeS/.005)),.006);
    assert.equal(line.bV,null);
  }
});
test('normal series RLC matches independent closed form at either output density',()=>{
 const s={...empty,components:[
  mod('R1','resistor',{resistance:10}),mod('L1','inductor',{inductance:.1}),
  mod('C1','capacitor',{capacitance:.0001}),source,scope
 ],wires:wires([
  ['V1.p','R1.a'],['R1.b','L1.a'],['L1.b','C1.a'],['C1.b','V1.n'],
  ['OSC1.a+','C1.a'],['OSC1.a-','V1.n'],
 ])};
 const exact=t=>{const a=50,w=Math.sqrt(100000-a*a);return 10*(1-Math.exp(-a*t)*(Math.cos(w*t)+a/w*Math.sin(w*t)));};
 for(const sampleCount of [41,401]){
   const rows=runStepTransient(s,{durationS:.04,sampleCount}).samples;
   assert.ok(Math.max(...rows.map(x=>Math.abs(x.aV-exact(x.timeS))))<.003);
 }
 assert.ok(runStepTransient(s,{durationS:.04}).samples.some(x=>x.aV>15));
});
test('scope reports differential voltage and refuses probes in a floating island, without inventing ground',()=>{
 const v={...rc,components:[...rc.components,mod('R2','resistor',{resistance:20})],
 wires:wires([...rcPairs.filter(x=>!x.includes('OSC1.b-')&&!x.includes('OSC1.b+')),['OSC1.b+','R2.a'],['OSC1.b-','R2.b']])};
 const out=runStepTransient(v);assert.equal(out.channels.b,false);assert.ok(out.samples.every(x=>x.bV===null));
 const reverse={...rc,wires:wires(rcPairs.map(pair=>pair.map(x=>x==='OSC1.a+'?'OSC1.a-':x==='OSC1.a-'?'OSC1.a+':x)))};
 const f=runStepTransient(reverse);assert.ok(f.samples[100].aV<0);
});
test('switch topology and negative source value follow the actual board',()=>{
 const build=closed=>({...empty,components:[mod('V1','dc-source',{voltage:-10}),R,C,scope,mod('S1','switch',{closed})],
 wires:wires([['V1.p','S1.a'],['S1.b','R1.a'],['R1.b','C1.a'],['C1.b','V1.n'],['OSC1.a+','C1.a'],['OSC1.a-','V1.n']])});
 assert.ok(runStepTransient(build(false)).samples.every(v=>v.aV===0));
 near(runStepTransient(build(true),{durationS:.01}).samples.at(-1).aV,-6.3212,.005);
});
test('parallel dividers and multiple capacitors are actual network solves, not preset curves',()=>{
 const components=[source,scope,R,mod('R2','resistor',{resistance:1000}),C,mod('C2','capacitor',{capacitance:1e-5})];
 const cs={...empty,components,wires:wires([['V1.p','R1.a'],['R1.b','R2.a'],['R2.b','V1.n'],
 ['R2.a','C1.a'],['R2.a','C2.a'],['C1.b','V1.n'],['C2.b','V1.n'],
 ['OSC1.a+','R2.a'],['OSC1.a-','V1.n']])};
 near(runStepTransient(cs,{durationS:.01}).samples.at(-1).aV,5*(1-Math.exp(-1)),.004);
});
test('ill-defined or unsupported setups reject clearly',()=>{
 assert.throws(()=>runStepTransient({...rc,power:false}),/Bench power/);
 assert.throws(()=>runStepTransient({...rc,mode:'ac'}),/Select DC/);
 assert.throws(()=>runStepTransient(rc,{durationS:Infinity}),/Time window/);
 assert.throws(()=>runStepTransient(rc,{sampleCount:90000}),/41–1001/);
 assert.throws(()=>runStepTransient(rc,{stepsPerSample:0}),/integration steps/);
 assert.throws(()=>runStepTransient({...rc,components:[...rc.components,mod('M1','ammeter')]}),/does not model Ammeter/);
 assert.throws(()=>runStepTransient({...rc,wires:wires([...rcPairs,['V1.n','V1.p']])}),/shorted/);
 assert.throws(()=>runStepTransient({...rc,wires:wires([...rcPairs,['V1.p','C1.a']])}),/impulse/);
 assert.throws(()=>runStepTransient({...rc,wires:[]}),/Patch both/);
 assert.throws(()=>runStepTransient({...rc,wires:[null]}),/invalid socket/);
});

test('2 Ω audited high-Q RLC does not change damping with capture window or sample density',()=>{
 const board={...STEP_BOARDS[2].make(),power:true};
 const r=board.components.find(x=>x.id==='R1');r.params.resistance=2;
 const exact=t=>{const w=Math.sqrt(1/(.01*1e-6)-100**2);return 10*(1-Math.exp(-100*t)*(Math.cos(w*t)+100/w*Math.sin(w*t)));};
 const clocks=[];
 for(const [durationS,sampleCount] of [[.006,401],[.012,401],[.06,401],[.06,41]]){
   const z=runStepTransient(board,{durationS,sampleCount});
   const maxError=Math.max(...z.samples.map(x=>Math.abs(x.bV-exact(x.timeS))));
   assert.ok(maxError<.10,'max error '+maxError+' at '+durationS+' s and '+sampleCount+' displayed samples');
   assert.ok(z.integration.maxStepS<z.sampleSpacingS);
   near(z.samples.at(-1).timeS,durationS,1e-14);
   clocks.push(z.samples.find(x=>Math.abs(x.timeS-.006)<1e-14).bV);
 }
 for(const v of clocks)near(v,clocks[0],.05);
});
test('L-stable integration resolves two RC scales separated by 100,000× without invented ringing',()=>{
 const board={...empty,components:[source,scope,R,mod('R2','resistor',{resistance:1e6}),
     mod('C1','capacitor',{capacitance:1e-9}),mod('C2','capacitor',{capacitance:1e-7})],
   wires:wires([['V1.p','R1.a'],['V1.p','R2.a'],['R1.b','C1.a'],['R2.b','C2.a'],['C1.b','V1.n'],['C2.b','V1.n'],
    ['OSC1.a+','C1.a'],['OSC1.a-','V1.n'],['OSC1.b+','C2.a'],['OSC1.b-','V1.n']])};
 for(const durationS of [.000002,.5]){
   for(const x of runStepTransient(board,{durationS,sampleCount:101}).samples){
     near(x.aV,-10*Math.expm1(-x.timeS/1e-6),.003);
     near(x.bV,-10*Math.expm1(-x.timeS/.1),.003);
     assert.ok(x.aV>=0&&x.aV<=10.000001);
   }
 }
});
test('an unresolved capture throws rather than returning partial calibrated-looking CSV samples',()=>{
 const board={...STEP_BOARDS[2].make(),power:true};
 board.components.find(x=>x.id==='R1').params.resistance=1e-5;
 assert.throws(()=>runStepTransient(board,{durationS:60,sampleCount:41}),/accuracy budget/);
});
test('shorted scope differential is zero even when not connected to the supply return',()=>{
 const board={...rc,components:[source,scope],wires:wires([['OSC1.a+','OSC1.a-']])};
 const result=runStepTransient(board);
 assert.deepEqual(result.channels,{a:true,b:false});
 assert.ok(result.samples.every(x=>x.aV===0&&x.bV===null));
});
