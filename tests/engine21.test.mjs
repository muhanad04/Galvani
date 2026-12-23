import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateBench } from '../app/engine.mjs';

const module=(id,type,params={})=>({id,type,params,x:0,y:0,rotation:0});
const source=(voltage=10,id='s')=>module(id,'dc-source',{voltage});
const acSource=(rms=6,phase=25,id='s')=>module(id,'ac-source',{rms,phase});
const resistor=(id,resistance)=>module(id,'resistor',{resistance});
const voltmeter=(params,id='v')=>module(id,'voltmeter',params);
const endpoint=text=>{ const [id,pin]=text.split('.'); return {id,pin}; };
function calculate(components,chains,{mode='dc',frequency=60}={}){
  let i=0;
  const wires=chains.flatMap(line=>{
    const pins=line.split(' ');
    return pins.slice(1).map((pin,j)=>({id:'w'+(++i),from:endpoint(pins[j]),to:endpoint(pin)}));
  });
  return evaluateBench({components,wires,mode,frequency,power:true});
}
const close=(got,want,abs=1e-12)=>assert.ok(Number.isFinite(got)&&Math.abs(got-want)<=abs,`expected ${want}; got ${got}`);
const ready=r=>{assert.equal(r.status,'ready',r.message);return r;};

test('10 MΩ input loads a 1 MΩ/1 MΩ divider to 100/21 V; default ideal remains exactly 5 V',()=>{
  const base=[source(),resistor('a',1e6),resistor('b',1e6),module('i','ammeter')];
  const leads=['s.p i.p','i.n a.a','a.b b.a v.p','s.n b.b v.n'];
  const ideal=ready(calculate([...base,voltmeter()],leads));
  close(ideal.readings.v.value,5);
  close(ideal.readings.i.value,5e-6,1e-14);
  assert.equal(Object.hasOwn(ideal.solution.branches,'v'),false);
  const loaded=ready(calculate([...base,voltmeter({loaded:true})],leads));
  close(loaded.readings.v.value,100/21);
  close(loaded.readings.v.inputResistance,1e7);
  close(loaded.readings.v.inputCurrent.value,10e-6/21,1e-14);
  const {i,b,v}=loaded.solution.branches;
  close(i,b+v,1e-14);
  close(i,110e-6/21,1e-14);
});

test('finite input only stamps a shunt when each terminal has an external patch lead',()=>{
  const comps=[source(),resistor('a',1e6),resistor('b',1e6),voltmeter({loaded:true}),voltmeter({},'ref')];
  const r=ready(calculate(comps,['s.p a.a','a.b b.a v.p ref.p','s.n b.b ref.n']));
  assert.equal(r.readings.v.reason,'unpatched');
  assert.equal(r.readings.v.inputCurrent,null);
  assert.equal(Object.hasOwn(r.solution.branches,'v'),false);
  close(r.readings.ref.value,5);
});

test('AC loaded RC filter uses complex admittance and preserves probe units and KCL',()=>{
  const R=1e6,C=1e-9;
  const r=ready(calculate([
    acSource(),resistor('r',R),module('c','capacitor',{capacitance:C}),
    voltmeter({loaded:true,inputResistance:R}),
  ],['s.p r.a','r.b c.a v.p','s.n c.b v.n'],{mode:'ac',frequency:1/(2*Math.PI*R*C)}));
  const magnitude=6/Math.sqrt(5), phase=25-Math.atan(.5)*180/Math.PI;
  close(r.readings.v.value,magnitude);
  close(r.readings.v.phase,phase);
  const probe=r.readings.v.inputCurrent;
  assert.equal(probe.unit,'A');assert.equal(probe.rms,true);
  close(probe.value,magnitude/R,1e-14);close(probe.phase,phase);
  const {r:total,c,v}=r.solution.branches;
  close(total.re,c.re+v.re,1e-14);close(total.im,c.im+v.im,1e-14);
});

test('one finite meter creates a common reference for two otherwise uncoupled powered islands',()=>{
  const parts=[source(10,'s1'),source(20,'s2'),module('sc','scope')];
  const leads=['s1.p v.p sc.a+','s1.n sc.a-','s2.p v.n sc.b+','s2.n sc.b-'];
  const ideal=ready(calculate([...parts,voltmeter()],leads));
  assert.equal(ideal.readings.v.value,null);assert.equal(ideal.readings.v.reason,'floating-reference');
  const load=ready(calculate([...parts,voltmeter({loaded:true})],leads));
  // A single coupling resistor cannot carry steady-state current without a return.
  close(load.readings.v.value,0);close(load.readings.v.inputCurrent.value,0);
  close(load.readings.sc.channels.A.value,10);close(load.readings.sc.channels.B.value,20);
});

test('phase is undefined for a balanced AC null, but a true nanovolt source retains magnitude and phase',()=>{
  const o={mode:'ac'};
  const balanced=ready(calculate(
    [acSource(6,23,'s1'),acSource(6,203,'s2'),voltmeter(),module('sc','scope')],
    ['s1.n s2.p sc.a-','s1.p v.p sc.a+','s2.n v.n'],o
  ));
  assert.equal(balanced.readings.v.value,0);
  assert.equal(balanced.readings.v.phase,null);
  close(balanced.readings.sc.channels.A.value,6);close(balanced.readings.sc.channels.A.phase,23);
  const small=ready(calculate(
    [acSource(1e-9,-31,'tiny'),acSource(10000,51,'large'),voltmeter()],
    ['tiny.n large.p v.n','tiny.p v.p'],o
  ));
  close(small.readings.v.value,1e-9,1e-18);
  close(small.readings.v.phase,-31);
});

test('open reasons distinguish loose leads, unenergized circuits, and missing common reference',()=>{
  const r=ready(calculate([
    source(),resistor('isolated',1e3),voltmeter({},'unpatched'),
    voltmeter({},'unenergized'),voltmeter({},'floating'),voltmeter({},'dc'),
    module('c','capacitor',{capacitance:1e-6}),module('sc','scope'),
  ],['s.p unpatched.p c.a dc.p sc.a+','c.b floating.p','s.n floating.n dc.n sc.a-','isolated.a unenergized.p','isolated.b unenergized.n']));
  assert.equal(r.readings.unpatched.reason,'unpatched');
  assert.equal(r.readings.unenergized.reason,'unenergized');
  assert.equal(r.readings.floating.reason,'floating-reference');
  assert.equal(r.readings.sc.channels.B.reason,'unpatched');
  close(r.readings.dc.value,10);
});

test('an explicit supply short and an ideal series meter bypass identify different actionable problems',()=>{
  const short=calculate([source()],['s.p s.n']);
  assert.equal(short.status,'error');
  assert.deepEqual(short.diagnostic,{code:'shorted-supply',module:'s'});
  const bypass=calculate([source(),resistor('r',1e3),module('i','ammeter')],['s.p i.p i.n r.a','s.n r.b']);
  assert.equal(bypass.status,'error');
  assert.deepEqual(bypass.diagnostic,{code:'bypassed-ideal-branch',module:'i'});
});

test('malformed input settings reject consistently and never produce a fabricated reading',()=>{
  for(const params of [{loaded:'loaded'},{loaded:true,inputResistance:Infinity},{loaded:true,inputResistance:0}]){
    const r=calculate([source(),voltmeter(params)],['s.p v.p','s.n v.n']);
    assert.equal(r.status,'error');assert.equal(r.readings.v.value,null);
    assert.match(r.message,/input (mode|resistance)/);
  }
});

const wattmeter=(id='w')=>module(id,'wattmeter');

test('four-terminal wattmeter across a 100 Ω load at 5 V RMS measures 250 mW and no extra load',()=>{
  const r=ready(calculate([
    acSource(5,41),wattmeter(),resistor('r',100),voltmeter(),
  ],['s.p w.i+','w.i- r.a w.v+ v.p','s.n r.b w.v- v.n'],{mode:'ac'}));
  const w=r.readings.w;
  assert.equal(w.unit,'W');assert.equal(w.status,'ok');assert.equal(w.rms,true);
  close(w.value,.25);close(w.apparent,.25);assert.equal(w.reactive,0);assert.equal(w.powerFactor,1);
  close(r.readings.v.value,5);
  const current=r.solution.branches.w;
  close(Math.hypot(current.re,current.im)/Math.SQRT2,.05);
});

test('wattmeter distinguishes inductive and capacitive vars at equal real and apparent power',()=>{
  const frequency=100, omega=2*Math.PI*frequency;
  for(const [leg,expected] of [
    [module('x','inductor',{inductance:80/omega}),.8],
    [module('x','capacitor',{capacitance:1/(80*omega)}),-.8],
  ]){
    const r=ready(calculate([
      acSource(10,-63),wattmeter(),resistor('r',60),leg,
    ],['s.p w.i+','w.i- r.a w.v+','r.b x.a','s.n x.b w.v-'],{mode:'ac',frequency}));
    close(r.readings.w.value,.6);close(r.readings.w.apparent,1);
    close(r.readings.w.reactive,expected);close(r.readings.w.powerFactor,.6);
  }
});

test('DC wattmeter respects the orientation of each coil independently',()=>{
  for(const reverseCurrent of [false,true]) for(const reverseVoltage of [false,true]){
    const [ip,im]=reverseCurrent?['w.i-','w.i+']:['w.i+','w.i-'];
    const [vp,vm]=reverseVoltage?['w.v-','w.v+']:['w.v+','w.v-'];
    const r=ready(calculate([source(5),wattmeter(),resistor('r',100)],[
      's.p '+ip,im+' r.a '+vp,'s.n r.b '+vm,
    ]));
    close(r.readings.w.value,reverseCurrent===reverseVoltage?.25:-.25);
    assert.equal(r.readings.w.reactive,null);assert.equal(r.readings.w.apparent,null);
    assert.equal(r.readings.w.powerFactor,null);
  }
});

test('AC reversed current coil yields negative real power and signed power factor',()=>{
  const r=ready(calculate([acSource(5),wattmeter(),resistor('r',100)],
    ['s.p w.i-','w.i+ r.a w.v+','s.n r.b w.v-'],{mode:'ac'}));
  close(r.readings.w.value,-.25);close(r.readings.w.apparent,.25);
  assert.equal(r.readings.w.reactive,0);assert.equal(r.readings.w.powerFactor,-1);
});

test('wattmeter rejects missing leads and unrelated voltage references without loading either circuit',()=>{
  const parts=[source(10),source(5,'remote'),wattmeter(),resistor('r',100)];
  const base=['s.p w.i+','w.i- r.a','s.n r.b w.v-'];
  const partial=ready(calculate(parts,base));
  assert.equal(partial.readings.w.status,'open');assert.equal(partial.readings.w.reason,'unpatched');
  assert.equal(partial.readings.w.value,null);close(partial.solution.branches.w,.1);
  const floating=ready(calculate(parts,[...base,'remote.p w.v+']));
  assert.equal(floating.readings.w.status,'open');assert.equal(floating.readings.w.reason,'floating-reference');
  assert.equal(floating.readings.w.apparent,null);close(floating.solution.branches.w,.1);
});

test('wattmeter with a real zero apparent load has zero W/var/VA and undefined PF; pure L has no false W',()=>{
  const shared=['s.p w.i+','w.i- load.a w.v+','s.n load.b w.v-'];
  const base=[acSource(5),wattmeter()];
  const zero=ready(calculate([...base,resistor('load',100)],[
    shared[0],shared[1]+' w.v-','s.n load.b',
  ],{mode:'ac'})).readings.w;
  assert.equal(zero.value,0);assert.equal(zero.reactive,0);assert.equal(zero.apparent,0);assert.equal(zero.powerFactor,null);
  const L=100/(2*Math.PI*60);
  const pure=ready(calculate([...base,module('load','inductor',{inductance:L})],shared,{mode:'ac'})).readings.w;
  assert.equal(pure.value,0);assert.equal(pure.powerFactor,0);close(pure.reactive,.25);
});
