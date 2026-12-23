import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluateBench} from '../app/engine.mjs';
import {parseFile,renderFile} from '../app/model.mjs';
import {readMotorBoard,makeMotorBoard} from '../app/motor22-board.mjs';

const part=(id,type,params={})=>({id,type,x:0,y:0,params,rotation:0});
const supply=(voltage=24,reverseSequence=false,id='PS1')=>part(id,'three-phase-source',{voltage,reverseSequence});
const res=(id,resistance)=>part(id,'resistor',{resistance});
const volt=id=>part(id,'voltmeter');
const watt=id=>part(id,'wattmeter');
const end=s=>{const [id,pin]=s.split('.');return {id,pin}};
const wires=nets=>nets.flatMap(net=>{
 const pins=net.split(' ');
 return pins.slice(1).map((pin,i)=>({from:end(pins[i]),to:end(pin)}));
}).map((wire,i)=>({id:'W'+(i+1),...wire}));
const bench=(components,nets=[],overrides={})=>({mode:'ac',frequency:60,power:true,components,wires:wires(nets),...overrides});
const near=(a,b,tol=1e-8)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=tol,`${a} should be within ${tol} of ${b}`);
const read=(value,phase,r)=>{assert.equal(r.status,'ok');assert.equal(r.rms,true);near(r.value,value);if(phase===null)assert.equal(r.phase,null);else near(r.phase,phase);};
const solve=b=>{const s=evaluateBench(b);assert.equal(s.status,'ready',s.message);return s;};

test('the three floating lines give 24 V RMS with ABC and ACB angles, with signed reversal',()=>{
 for(const reverse of [false,true]){
  const s=solve(bench([supply(24,reverse),...['AB','BC','CA','BA'].map(volt)],
   ['PS1.a AB.p CA.n BA.n','PS1.b AB.n BC.p BA.p','PS1.c BC.n CA.p']));
  const d=reverse?-1:1;
  for(const [id,phase] of [['AB',30],['BC',-90],['CA',150],['BA',-150]])read(24,d*phase,s.readings[id]);
  assert.equal(Object.keys(s.solution.branches).length,0,'internal ideal constraints must not leak as terminals/parts');
 }
});

test('two wattmeters read 36 + 48 = 84 W on a real unbalanced delta with line C common',()=>{
 const net=['PS1.a WA.i+ WA.v+','PS1.b WB.i+ WB.v+','PS1.c WA.v- WB.v- RBC.b RCA.a',
            'WA.i- RAB.a RCA.b','WB.i- RAB.b RBC.a'];
 const s=solve(bench([supply(),watt('WA'),watt('WB'),res('RAB',12),res('RBC',24),res('RCA',48)],net));
 const {WA,WB}=s.readings;near(WA.value,36);near(WB.value,48);
 near(WA.value+WB.value,24**2*(1/12+1/24+1/48));
 near(WA.reactive,-24*Math.sqrt(3));near(WB.reactive,24*Math.sqrt(3));
 // A single source change and lead swap both affect the physical solution.
 const reversed=solve(bench([supply(12,true),watt('WA'),watt('WB'),res('RAB',12),res('RBC',24),res('RCA',48)],
   net.map(line=>line.replace('WA.v+','WA.temp').replace('WA.v-','WA.v+').replace('WA.temp','WA.v-')))).readings;
 near(reversed.WA.value,-9);near(reversed.WB.value,12);
});

test('pure inductive balanced wye produces a negative wattmeter and sequence exchanges the readings',()=>{
 const inductors=['A','B','C'].map(id=>part('L'+id,'inductor',{inductance:8/(2*Math.PI*60)}));
 const lines=['PS1.a WA.i+ WA.v+','PS1.b WB.i+ WB.v+','PS1.c WA.v- WB.v- LC.a',
  'WA.i- LA.a','WB.i- LB.a','LA.b LB.b LC.b'];
 const expectedHalf=24**2/(2*Math.sqrt(3)*8);
 for(const reverse of [false,true]){
  const {WA,WB}=solve(bench([supply(24,reverse),watt('WA'),watt('WB'),...inductors],lines)).readings;
  near(WA.value,reverse?-expectedHalf:expectedHalf);near(WB.value,-WA.value);
  near(WA.value+WB.value,0);
 }
});

test('ordinary supply and scope work alongside a floating source; ground is never assumed',()=>{
 const sine=part('V2','ac-source',{rms:5,phase:0}),ground=part('G','ground'),scope=part('S','scope');
 const b=bench([supply(),sine,ground,scope,volt('VM')],['PS1.a S.a+','PS1.b S.a-','V2.p S.b+','V2.n S.b- G.g VM.n','PS1.c VM.p']);
 const {S,VM}=solve(b).readings;
 read(24,30,S.channels.A);read(5,0,S.channels.B);
 assert.equal(VM.value,null);assert.equal(VM.reason,'floating-reference');
 const paired=solve({...b,wires:[...b.wires,{id:'W100',from:end('PS1.c'),to:end('G.g')}]});
 read(0,null,paired.readings.VM);
});

test('direct phase shorts have a named diagnostic and no invented voltage',()=>{
 for(const [a,b] of [['a','b'],['a','c'],['b','c']]){
  const state=bench([supply(),volt('VM')],[`PS1.${a} PS1.${b} VM.p`,'PS1.c VM.n']);
  const r=evaluateBench(state);
  assert.equal(r.status,'error');assert.deepEqual(r.diagnostic,{module:'PS1',code:'shorted-supply'});
  assert.ok(r.message.includes(a.toUpperCase()+' and '+b.toUpperCase()));
  assert.equal(r.readings.VM.value,null);
 }
 const state=bench([supply(),part('S','switch',{closed:true})],['PS1.b S.a','S.b PS1.c']);
 assert.equal(evaluateBench(state).diagnostic?.code,'shorted-supply');
});

test('in DC each phase terminal is high impedance; power-off is not a calibrated zero',()=>{
 const state=bench([supply(),part('V2','dc-source',{voltage:12}),res('R1',10),res('R2',10),volt('VM')],
   ['V2.p R1.a PS1.a','R1.b R2.a VM.p PS1.b','R2.b V2.n VM.n PS1.c'],{mode:'dc'});
 const s=solve(state);near(s.readings.VM.value,6);
 assert.equal(s.readings.VM.rms,false);
 const noDc=bench([supply(),volt('VM')],['PS1.a VM.p','PS1.b VM.n'],{mode:'dc'});
 assert.equal(solve(noDc).readings.VM.value,null);assert.match(solve(noDc).message,/inactive in DC/);
 assert.equal(evaluateBench({...state,power:false}).readings.VM.status,'off');
});

test('legacy motor files reopen with legacy source defaults; invalid phase settings do not run',()=>{
 const old=parseFile(renderFile(makeMotorBoard()));
 assert.deepEqual(old.components[0].params,{voltage:400,reverseSequence:false});
 assert.equal(old.power,false);
 assert.equal(readMotorBoard({...old,power:true}).ready,true);
 assert.equal(solve({...old,power:true}).solution.branches.PS1,undefined);
 for(const params of [{voltage:-1},{voltage:601},{reverseSequence:'false'}]){
   assert.equal(evaluateBench(bench([part('PS1','three-phase-source',params)])).status,'error');
 }
 const motor=part('M1','induction-motor');
 assert.match(evaluateBench(bench([motor,volt('VM')],['M1.a VM.p'])).message,/dedicated motor bench/i);
});

test('three-phase defaults are legacy 400 V, explicitly set zero carries no phase',()=>{
 const endpoints=['PS1.a VM.p','PS1.c VM.n'];
 read(400,-30,solve(bench([part('PS1','three-phase-source'),volt('VM')],endpoints)).readings.VM);
 read(0,null,solve(bench([supply(0),volt('VM')],endpoints)).readings.VM);
});
