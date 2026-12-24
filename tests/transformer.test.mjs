import test from 'node:test';
import assert from 'node:assert/strict';
import {solveAC,solveDC} from '../app/physics/linear.mjs';
import {evaluateBench} from '../app/engine.mjs';
import {FIXTURES} from '../app/fixtures.mjs';
import {CATALOG,TRANSFORMER} from '../app/catalog.mjs';
import {analyzeConnections} from '../app/diagnostics23.mjs';
import {layoutSchematic,renderSVG} from '../app/schematic25-layout.mjs';
import {circuitTikz} from '../app/circuitikz25.mjs';
import {parseFile,renderFile} from '../app/model.mjs';
import {listParameters29} from '../app/sweep29-engine.mjs';
import {analyzeHarmonics} from '../app/spectrum24.mjs';

const near=(x,y,tol=1e-9)=>assert.ok(Math.abs(x-y)<=tol*Math.max(1,Math.abs(y)),`${x} is not ${y}`);
const phasor=(z,[re,im],tol)=>{near(z.re,re,tol);near(z.im,im,tol);};
const bench=(id,edit=()=>{})=>{const b={...FIXTURES.find(f=>f.id===id).make(),power:true};edit(b,x=>b.components.find(c=>c.id===x));return b;};
const read=(b,id)=>{const r=evaluateBench(b);assert.equal(r.status,'ready',r.message);return r.readings[id];};
const T={id:'T',kind:'T',a:'p',b:'0',c:'s',d:'0',ratio:2,r1:4,r2:1,leak1:.012,leak2:.003,magnetizing:3,core:4800};
const swap=(b,pin,other)=>{for(const w of b.wires)for(const e of [w.from,w.to])if(e.id==='T1'&&(e.pin===pin||e.pin===other))e.pin=e.pin===pin?other:pin;};

test('matches an independent ngspice 47 run of a loaded 2:1 coupled-inductor transformer',()=>{
  // Its L1 = 2 H, L2 = 0.5 H, k = 0.995 is this T model with Lm = a·M; its core loss sits at the terminals.
  const M=.995;
  const s=solveAC({parts:[{id:'V',kind:'V',a:'in',b:'0',value:0,acMag:120},{id:'RS',kind:'R',a:'in',b:'p',value:.5},
    {id:'RC',kind:'R',a:'p',b:'0',value:20000},{id:'RL',kind:'R',a:'s',b:'0',value:100},
    {...T,r1:2,r2:.5,leak1:2-2*M,leak2:.5-M/2,magnetizing:2*M,core:1e12}]},50);
  phasor(s.nodes.p,[119.8497909526312,.09659684329588651],1e-7);
  phasor(s.nodes.s,[59.0265118716089,-.6811729962408754],1e-7);
  phasor(s.branches.T,[.2944256051899922,-.1931985164339378],1e-7);
  phasor(s.branches['T:2'],[-.590265118716073,.00681172996240857],1e-7);
});
test('power in equals load power plus copper and core losses',()=>{
  const {nodes,branches:i}=solveAC({parts:[{id:'V',kind:'V',a:'p',b:'0',value:0,acMag:240},T,{id:'RL',kind:'R',a:'s',b:'0',value:60}]},50);
  const sq=z=>z.re**2+z.im**2,w=2*Math.PI*50,e={re:240-(4*i.T.re-w*.012*i.T.im),im:-(4*i.T.im+w*.012*i.T.re)};
  near(nodes.p.re*i.T.re,sq(nodes.s)/60+4*sq(i.T)+sq(i['T:2'])+sq(e)/4800);
});
test('a turns ratio of a refers a load as a² and near-ideal windings give V1/V2 = a',()=>{
  const ideal={...T,ratio:5,r1:.001,r2:.001,leak1:0,leak2:0,magnetizing:1e6,core:1e9};
  const s=solveAC({parts:[{id:'V',kind:'V',a:'p',b:'0',value:0,acMag:100},ideal,{id:'RL',kind:'R',a:'s',b:'0',value:10}]},50);
  near(s.nodes.s.re,20,1e-3);near(100/s.branches.T.re,250,1e-3);
});
test('at DC each winding is only its copper resistance',()=>{
  const s=solveDC({parts:[{id:'V',kind:'V',a:'p',b:'0',value:12},T,{id:'RL',kind:'R',a:'s',b:'0',value:60}]});
  near(s.branches.T,3);assert.equal(s.nodes.s,0);assert.equal(s.branches['T:2'],0);
});
test('open- and short-circuit benches give back the parameters a student would derive',()=>{
  const {primaryResistance:R1,secondaryResistance:R2,primaryLeakage:L1,secondaryLeakage:L2,coreResistance:Rc}=Object.fromEntries(Object.entries(TRANSFORMER).map(([k,p])=>[k,p.value]));
  const open=bench('xfmr-open'),short=bench('xfmr-short');
  const P=read(open,'WM1').value,I=read(open,'AM1').value;
  near((240**2)/(P-I*I*R1),Rc,.01);
  const Ps=read(short,'WM1').value,Is=read(short,'AM1').value;
  near(Ps/Is**2,R1+4*R2,.01);
  near(Math.sqrt((11.5/Is)**2-(Ps/Is**2)**2)/(2*Math.PI*50),L1+4*L2,.01);
});
test('swapping one winding turns the subtractive polarity test into the sum',()=>{
  near(read(bench('xfmr-polarity'),'VM1').value,120.58,1e-3);
  near(read(bench('xfmr-polarity',b=>swap(b,'x1','x2')),'VM1').value,359.4,1e-3);
});
test('regulation: resistive and inductive loads lower the voltage, a capacitive load raises it',()=>{
  const at=(type,params)=>read(bench('xfmr-load',(b,c)=>Object.assign(c('RL1'),{type,params})),'VM1').value;
  const off=read(bench('xfmr-load',(b,c)=>{c('S1').params.closed=false;}),'VM1').value;
  const [r,l,c]=[at('resistor',{resistance:60}),at('inductor',{inductance:60/(100*Math.PI)}),at('capacitor',{capacitance:1/(60*100*Math.PI)})];
  near(off,119.42,1e-3);assert.ok(r<off&&l<off&&c>off,`${off} ${r} ${l} ${c}`);
});
test('an isolated secondary is measurable by itself, never against the primary',()=>{
  const across=bench('xfmr-ratio',b=>{b.wires.find(w=>w.to.id==='VM2'&&w.to.pin==='n').from={id:'GND1',pin:'g'};});
  const r=read(across,'VM2');assert.equal(r.value,null);assert.equal(r.reason,'floating-reference');
  assert.ok(read(bench('xfmr-ratio'),'VM2').value>119);
  const tied=bench('xfmr-ratio',b=>b.wires.push({id:'W90',from:{id:'T1',pin:'x2'},to:{id:'GND1',pin:'g'}}));
  near(read(tied,'VM2').value,read(bench('xfmr-ratio'),'VM2').value);
});
test('a chain of transformers and a shorted winding still solve',()=>{
  const s=solveAC({parts:[{id:'V',kind:'V',a:'p',b:'0',value:0,acMag:240},{...T,id:'A',c:'m'},{...T,id:'B',a:'m',c:'q'},{id:'RL',kind:'R',a:'q',b:'0',value:500}]},50);
  assert.ok(Math.hypot(s.nodes.q.re,s.nodes.q.im)>57&&Math.hypot(s.nodes.q.re,s.nodes.q.im)<60);
  const shorted=bench('xfmr-open',b=>b.wires.push({id:'W91',from:{id:'T1',pin:'x1'},to:{id:'T1',pin:'x2'}}));
  assert.ok(read(shorted,'AM1').value>15);assert.equal(read(shorted,'VM1').value,0);
  assert.ok(analyzeConnections(shorted).warnings.some(w=>/T1 secondary: winding is shorted/.test(w.text)));
});
test('meters at the reference node never trip the accuracy check, whatever the values',()=>{
  // Repeatable pseudo-random settings across the inspector's practical range.
  let seed=7;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647,log=(lo,hi)=>lo*(hi/lo)**rnd();
  for(let k=0;k<400;k++)for(const id of ['xfmr-short','xfmr-load']){
    const b=bench(id,(x,c)=>{x.frequency=log(1,1e4);c('AC1').params.rms=log(1e-3,1e4);
      Object.assign(c('T1').params,{ratio:log(.05,50),primaryResistance:log(.01,1e3),secondaryResistance:log(.01,1e3),primaryLeakage:log(1e-5,1),
        secondaryLeakage:log(1e-5,1),magnetizingInductance:log(.01,1e3),coreResistance:log(10,1e6)});});
    assert.equal(evaluateBench(b).status,'ready',JSON.stringify([id,k]));
  }
});
test('settings round-trip, reject nonsense, and can be swept in AC only',()=>{
  const b=bench('xfmr-load');
  b.components.find(c=>c.id==='T1').params={ratio:.5};
  assert.deepEqual(parseFile(renderFile(b)).components.find(c=>c.id==='T1').params,{...CATALOG.transformer.defaults,ratio:.5});
  assert.throws(()=>parseFile(renderFile(bench('xfmr-load',(x,c)=>{c('T1').params.ratio=0;}))),/range/);
  assert.equal(evaluateBench(bench('xfmr-load',(x,c)=>{c('T1').params.ratio=-2;})).status,'error');
  assert.ok(listParameters29(b).some(p=>p.key==='T1.ratio'&&p.unit==='1'));
  assert.ok(!listParameters29({...b,mode:'dc'}).some(p=>p.key.startsWith('T1.')));
  assert.equal(CATALOG.transformer.pins.length,4);
});
test('DC on a transformer is flagged; harmonics pass through one',()=>{
  assert.ok(analyzeConnections({...bench('xfmr-ratio'),mode:'dc'}).warnings.some(w=>/passes no DC/.test(w.text)));
  const b=bench('xfmr-ratio');b.components.push({id:'OSC1',type:'scope',x:0,y:0,rotation:0,params:{}});
  b.wires.push({id:'W92',from:{id:'T1',pin:'x1'},to:{id:'OSC1',pin:'a+'}},{id:'W93',from:{id:'T1',pin:'x2'},to:{id:'OSC1',pin:'a-'}});
  const rows=analyzeHarmonics(b,{stimulus:'square',orders:5}).rows;near(rows[0].A,119.42,1e-3);near(rows[2].A/rows[0].A,1/3,.01);
});
test('the drawing keeps both loops, their nets and the polarity dots',()=>{
  const dots=b=>{const s=layoutSchematic(b),w=s.placements.find(p=>p.kind==='transformer').windings;return {s,flipped:w.x1[1]>w.x2[1]};};
  const plain=dots(bench('xfmr-load'));assert.equal(plain.s.layout,'circuit');assert.equal(plain.flipped,false);
  const s=plain.s,net=(id,p)=>s.components.find(c=>c.id===id).pins.find(q=>q.id===p).net;
  for(const [id,a,b] of [['S1','a','b'],['AM1','p','n'],['RL1','a','b']]){const p=s.placements.find(q=>q.id===id);assert.deepEqual([p.fromNet,p.toNet],[net(id,a),net(id,b)]);}
  assert.match(renderSVG(s),/data-part="T1"/);assert.match(circuitTikz(s),/circle\[radius/);
  const crossed=layoutSchematic(bench('xfmr-ratio',b=>swap(b,'h1','h2')));
  const w=crossed.placements.find(p=>p.kind==='transformer').windings;assert.ok(w.h1[1]>w.h2[1],'dot follows H1 to the bottom');
});
