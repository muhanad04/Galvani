import test from 'node:test';
import assert from 'node:assert/strict';
import {listParameters29,listTraces29,prepareSweep29,SWEEP_LIMITS_29} from '../app/sweep29-engine.mjs';
import {makeMotorBoard} from '../app/motor22-board.mjs';

const part=(id,type,params={})=>({id,type,x:0,y:0,params,rotation:0});
const source=part('PS1','three-phase-source',{voltage:24,reverseSequence:false});
const watt=id=>part(id,'wattmeter');
const passive=(id,r)=>part(id,'resistor',{resistance:r});
const end=s=>{const [id,pin]=s.split('.');return {id,pin};};
const wire=nets=>nets.flatMap(n=>{
 const w=n.split(' ');
 return w.slice(1).map((x,i)=>({from:end(w[i]),to:end(x)}));
}).map((v,i)=>({id:'W'+(i+1),...v}));
const deltaNets=['PS1.a WM1.i+ WM1.v+','PS1.b WM2.i+ WM2.v+','PS1.c WM1.v- WM2.v- RBC.b RCA.a',
 'WM1.i- RAB.a RCA.b','WM2.i- RAB.b RBC.a'];
const make=(parts,nets,overrides={})=>({name:'Pure sweep test',mode:'ac',frequency:60,power:false,components:parts,wires:wire(nets),...overrides});
const delta=()=>make([structuredClone(source),watt('WM1'),watt('WM2'),passive('RAB',12),passive('RBC',24),passive('RCA',48)],deltaNets);
const powerTraces=['WM1.P','WM2.P','sum-watts'],config=(s={})=>({parameterKey:'PS1.voltage',traceKeys:powerTraces,start:12,stop:24,count:7,spacing:'linear',...s});
const close=(x,y,tol=1e-10)=>assert.ok(Number.isFinite(x)&&Math.abs(x-y)<=tol,`${x} ≈ ${y}`);
const ok=(r,v)=>{assert.equal(r.status,'ok');assert.equal(r.reason,null);close(r.value,v);};

test('three-phase sweep re-solves patched delta and scales 21 W to 84 W without touching live power',()=>{
 const b=delta(),save=JSON.stringify(b),o=config(),setting=prepareSweep29(b,o);
 assert.equal(JSON.stringify(b),save);assert.notEqual(setting.board,b);
 assert.equal(setting.board.power,false);assert.equal(setting.board.components[0].params.voltage,24);
 assert.deepEqual(setting.config,o);
 assert.equal(setting.parameter.key,'PS1.voltage');assert.equal(setting.parameter.unit,'V');
 assert.deepEqual(setting.traces.map(x=>x.key),o.traceKeys);
 assert.equal(setting.traces[2].label,'Signed sum: WM1 + WM2');
 const points=[...setting.points];
 assert.equal(points.length,7);
 assert.equal(points[0].x,12);assert.equal(points.at(-1).x,24);
 for(const {x,readings:[w1,w2,sum]} of points){
   ok(w1,x*x*(1/(12*2)+1/48));ok(w2,x*x*(1/(12*2)+1/24));
   ok(sum,x*x*(1/12+1/24+1/48));
 }
 close(points[0].readings[2].value,21);close(points.at(-1).readings[2].value,84);
 assert.equal(JSON.stringify(b),save);
});

test('pending runs use a fixed board/config snapshot independent of later live edits',()=>{
 const b=delta();b.power=true;
 const mutable=config({traceKeys:[...powerTraces]});
 const run=prepareSweep29(b,mutable);
 assert.equal(run.board.power,false);assert.equal(b.power,true);
 b.components[0].params.voltage=400;b.components[3].params.resistance=900;
 b.wires.splice(0);
 mutable.traceKeys.splice(0);mutable.start=44;
 const rows=[...run.points];
 ok(rows[0].readings[2],21);ok(rows.at(-1).readings[2],84);
 assert.equal(b.power,true);assert.equal(run.board.components[0].params.voltage,24);
 assert.deepEqual(run.config.traceKeys,powerTraces);
});

test('low-power-factor readings stay signed; ideal zero is not a gap',()=>{
 const l=['A','B','C'].map(id=>part('L'+id,'inductor',{inductance:8/(2*Math.PI*60)}));
 const b=make([structuredClone(source),watt('WM1'),watt('WM2'),...l],
   ['PS1.a WM1.i+ WM1.v+','PS1.b WM2.i+ WM2.v+','PS1.c WM1.v- WM2.v- LC.a',
    'WM1.i- LA.a','WM2.i- LB.a','LA.b LB.b LC.b']);
 for(const reverse of [false,true]){
   b.components[0].params.reverseSequence=reverse;
   const rows=[...prepareSweep29(b,config({start:0,count:3})).points];
   for(const {x,readings:[w1,w2,sum]} of rows){
     const p=x*x/(2*Math.sqrt(3)*8);
     ok(w1,reverse?-p:p);ok(w2,reverse?p:-p);ok(sum,0);
   }
   assert.equal(rows[0].readings[2].value,0);
   assert.equal(rows.at(-1).readings[reverse?0:1].value<0,true);
 }
});

test('one unplugged wattmeter produces a gap while the other reads; shorted source gives solver error',()=>{
 const loose=delta();
 loose.wires=loose.wires.filter(w=>!(w.to.id==='WM1'&&w.to.pin==='v+')&&!(w.from.id==='WM1'&&w.from.pin==='v+'));
 for(const {x,readings:[w1,w2,total]} of prepareSweep29(loose,config()).points){
   assert.deepEqual(w1,{value:null,status:'open',reason:'unpatched'});
   ok(w2,x*x/12);
   assert.deepEqual(total,{value:null,status:'open',reason:'WM1: unpatched'});
 }
 const bad=delta();bad.wires.push(...wire(['PS1.a PS1.b']));
 const {value,status,reason}=[...prepareSweep29(bad,config()).points][0].readings[0];
 assert.equal(value,null);assert.equal(status,'error');assert.match(reason,/PS1.*shorted/);
 const floating=delta();
 floating.components.push(part('V1','ac-source',{rms:12}),part('VM1','voltmeter'));
 floating.wires.push(...wire(['PS1.b VM1.p','V1.n VM1.n']));
 const row=[...prepareSweep29(floating,config({traceKeys:['VM1.V'],count:2})).points][0];
 assert.deepEqual(row.readings[0],{value:null,status:'open',reason:'floating-reference'});
});

test('RC corner follows analytic response as frequency changes in positive log spacing',()=>{
 const c=1e-6,r=1000,corner=1/(2*Math.PI*r*c);
 const b=make([part('V2','ac-source',{rms:10,phase:0}),part('OSC1','scope'),passive('R1',r),part('C1','capacitor',{capacitance:c})],
   ['V2.p OSC1.a+ R1.a','R1.b C1.a OSC1.b+','V2.n C1.b OSC1.b- OSC1.a-']);
 const p=listParameters29(b).find(t=>t.key==='C1.capacitance');
 assert.deepEqual([p.unit,p.value,p.min],['F',1e-6,1e-12]);
 const rows=[...prepareSweep29(b,config({parameterKey:'frequency',traceKeys:['OSC1.A','OSC1.B'],start:corner/10,stop:10*corner,count:3,spacing:'log'})).points];
 close(rows[1].x,corner);
 for(const {x,readings:[a,b]} of rows){ok(a,10);ok(b,10/Math.hypot(1,x/corner));}
 ok(rows[1].readings[1],10/Math.SQRT2);
});

test('controls and their numerical bounds are mode- and SI-correct',()=>{
 const parts=[part('V1','dc-source'),part('AC1','ac-source'),part('L1','inductor'),part('C1','capacitor'),
  part('K1','relay-coil'),part('VM1','voltmeter',{loaded:true}),part('VM2','voltmeter'),part('S1','switch'),structuredClone(source),watt('WM1')];
 const b=make(parts,[]);
 const ac=Object.fromEntries(listParameters29(b).map(p=>[p.key,p]));
 assert.equal(ac.frequency.min,.01);assert.equal(ac.frequency.max,10_000_000);
 assert.equal(ac['V1.voltage'],undefined);assert.equal(ac['PS1.reverseSequence'],undefined);
 assert.equal(ac['VM2.inputResistance'],undefined);
 assert.deepEqual([ac['L1.inductance'].value,ac['L1.inductance'].unit],[.1,'H']);
 assert.deepEqual([ac['K1.inductance'].value,ac['K1.inductance'].min,ac['K1.inductance'].max],[.24,1e-6,100]);
 assert.deepEqual([ac['VM1.inputResistance'].value,ac['VM1.inputResistance'].unit,ac['VM1.inputResistance'].min,ac['VM1.inputResistance'].max],[10_000_000,'Ω',1,1e12]);
 assert.deepEqual(listParameters29({...b,mode:'dc'}).map(p=>p.key),['V1.voltage','K1.resistance','VM1.inputResistance']);
 assert.equal(listTraces29(b).some(t=>t.key==='sum-watts'),false);
 assert.equal(listTraces29({...b,components:[...parts,watt('WM2'),watt('WM3')]}).some(t=>t.key==='sum-watts'),false);
});

test('malformed bounds/choices are rejected before work; count and number of traces are bounded',()=>{
 const b=delta();
 for(const input of [
   {start:-1},{start:0,spacing:'log'},{stop:601},{start:'12'},{stop:Infinity},{start:12,stop:12},{start:24,stop:12},
   {traceKeys:['WM1.P','WM1.P']},{traceKeys:['VM.P']},{traceKeys:[]},{traceKeys:null},{traceKeys:['WM1.P', ...Array(8).fill('WM2.P')]},
   {parameterKey:'PS1.reverseSequence'},{parameterKey:'VM1.V'},{count:1},{count:2.4},{count:SWEEP_LIMITS_29.maxPoints+1},{spacing:'none'},
   {start:24,stop:24+Number.EPSILON*16,count:6}
 ]){
   assert.throws(()=>prepareSweep29(b,config(input)));
 }
 assert.equal([...prepareSweep29(b,config({count:SWEEP_LIMITS_29.maxPoints})).points].length,SWEEP_LIMITS_29.maxPoints);
});

test('dedicated motor bench stays in motor tools, not unpowered generic sweep',()=>{
 const b=makeMotorBoard();
 assert.deepEqual(listParameters29(b),[]);assert.deepEqual(listTraces29(b),[]);
 assert.throws(()=>prepareSweep29(b,config()),/dedicated motor bench/);
});
