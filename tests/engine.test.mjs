import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluateBench} from '../app/engine.mjs';

const part=(id,type,params={})=>({id,type,x:0,y:0,rotation:0,params});
const src=(voltage=12,id='s')=>part(id,'dc-source',{voltage});
const sine=(rms=5,phase=0,id='s')=>part(id,'ac-source',{rms,phase});
const R=(id,resistance)=>part(id,'resistor',{resistance});
const L=(id,inductance)=>part(id,'inductor',{inductance});
const C=(id,capacitance)=>part(id,'capacitor',{capacitance});
const V=(id='v')=>part(id,'voltmeter');
const A=(id='i')=>part(id,'ammeter');
const G=(id='g')=>part(id,'ground');
const scope=(id='sc')=>part(id,'scope');
const S=(closed)=>part('sw','switch',{closed});
const end=s=>{const [id,pin]=s.split('.');return {id,pin};};
function bench(components, connections, mode='dc',frequency=50) {
  let i=0;
  const wires=connections.flatMap(chain=>{
    const p=chain.split(' ');
    return p.slice(1).map((x,k)=>({id:'wire'+(++i),from:end(p[k]),to:end(x)}));
  });
  return {components,wires,mode,frequency,power:true};
}
const solve=(parts,conns,mode='dc',f=50)=>evaluateBench(bench(parts,conns,mode,f));
function near(n,e,tol=1e-10){assert.ok(Number.isFinite(n)&&Math.abs(n-e)<=Math.max(1,Math.abs(e))*tol,`got ${n}; expected ${e}`);}
function ok(r){assert.equal(r.status,'ready',r.message);return r.readings;}
function open(v){assert.equal(v.status,'open');assert.equal(v.value,null);assert.equal(v.phase,null);}
test('DC divider works on a freely wired floating board, independent of jack/lead order',()=>{
  const state=bench([src(),R('a',1000),R('b',2000),V(),A()],['s.p i.p','i.n a.a','a.b b.a v.p','s.n b.b v.n']);
  const result=evaluateBench(state);
  const {v,i}=ok(result);near(v.value,8);near(i.value,.004);assert.equal(i.unit,'A');assert.equal(i.rms,false);assert.equal(i.phase,null);
  near(result.solution.branches.s,-.004);
  state.components.reverse(); state.wires.reverse().forEach(w=>{[w.from,w.to]=[w.to,w.from]});
  near(ok(evaluateBench(state)).v.value,8);
});
test('signed reversed voltage and current lead readings',()=>{
  const {v,i}=ok(solve([src(),R('r',1000),V(),A()],['s.p v.n i.n','i.p r.a','r.b s.n v.p']));
  near(v.value,-12);near(i.value,-.012);
});
test('parallel branches: source and both branch series currents satisfy KCL',()=>{
  const r=ok(solve([src(6),A('in'),A('ia'),A('ib'),R('a',100),R('b',200)],['s.p in.p','in.n ia.p ib.p','ia.n a.a','ib.n b.a','s.n a.b b.b']));
  near(r.ia.value,.06);near(r.ib.value,.03);near(r.in.value,r.ia.value+r.ib.value);
});
test('scope AC magnitudes are RMS for source and RC at cutoff (two independent differential pairs)',()=>{
  const f=1/(2*Math.PI*1000*1e-6);
  const r=ok(solve([sine(5,30),R('r',1000),C('c',1e-6),scope(),A()],['s.p i.p sc.a+','i.n r.a','r.b c.a sc.b+','s.n c.b sc.a- sc.b-'],'ac',f));
  near(r.sc.channels.A.value,5);near(r.sc.channels.A.phase,30);
  near(r.sc.channels.B.value,5/Math.sqrt(2));near(r.sc.channels.B.phase,-15);
  near(r.i.value,5/(Math.sqrt(2)*1000));near(r.i.phase,75);
  assert.equal(r.i.rms,true);assert.equal(r.sc.channels.B.unit,'V');
});
test('RLC series at ideal resonance yields purely resistive input and correct sign on reactances',()=>{
  const f=1/(2*Math.PI*Math.sqrt(.1*1e-6));
  const r=ok(solve([sine(3),R('r',100),L('l',.1),C('c',1e-6),scope(),A()],['s.p i.p','i.n r.a','r.b l.a sc.a+','l.b c.a sc.a- sc.b+','s.n c.b sc.b-'],'ac',f));
  near(r.i.value,.03);near(r.i.phase,0);
  near(r.sc.channels.A.phase,90);near(r.sc.channels.B.phase,-90);
  near(r.sc.channels.A.value,.03*Math.sqrt(.1/1e-6));near(r.sc.channels.B.value,r.sc.channels.A.value);
});
test('scope B remains measurable if A is unplugged; unloaded socket returns null not zero',()=>{
  const r=ok(solve([src(4),scope(),V(),A()],['s.p sc.b+ v.p','s.n sc.b-']));
  open(r.v);open(r.i);open(r.sc.channels.A);near(r.sc.channels.B.value,4);
});
test('ground modules across the board are an electrical reference, not just decorative',()=>{
  const r=ok(solve([src(),G('g1'),G('g2'),V(),R('r',1000)],['s.n g1.g','s.p r.a v.p','r.b g2.g v.n']));
  near(r.v.value,12);
});
test('two floating powered islands cannot be compared; explicit common reference enables comparison',()=>{
  const comps=[src(12,'s1'),src(5,'s2'),V(),scope()];
  const conns=['s1.p v.p sc.a+','s1.n sc.a-','s2.p v.n sc.b+','s2.n sc.b-'];
  let r=ok(solve(comps,conns));open(r.v);near(r.sc.channels.A.value,12);near(r.sc.channels.B.value,5);
  r=ok(solve([...comps,G('g1'),G('g2')],[...conns,'s1.n g1.g','s2.n g2.g']));near(r.v.value,7);
});
test('open switch permits real zero current in complete wired series string; closed switch drives load',()=>{
  const conns=['s.p i.p','i.n sw.a','sw.b r.a v.p','s.n r.b v.n'];
  const comp=closed=>[src(),A(),V(),S(closed),R('r',600)];
  let r=ok(solve(comp(false),conns));near(r.v.value,0);near(r.i.value,0);
  r=ok(solve(comp(true),conns));near(r.v.value,12);near(r.i.value,.02);
});
test('a shorted differential reads zero in DC/AC while distinct floating or unpatched leads stay missing',()=>{
  const connections=['s.p known.p','s.n known.n','r.a island.p','r.b island.n','tied.p tied.n','sc.a+ sc.a-','dangling.p r.a'];
  for(const [excitation,mode] of [[src(0),'dc'],[sine(0),'ac']]){
    const r=ok(solve([excitation,V('known'),V('island'),V('tied'),V('dangling'),R('r',10),scope()],connections,mode));
    for(const v of [r.known,r.tied,r.sc.channels.A]){
      assert.equal(v.value,0);assert.equal(v.status,'ok');assert.equal(v.phase,null);assert.equal(v.rms,mode==='ac');
    }
    open(r.island);open(r.dangling);open(r.sc.channels.B);
  }
});
test('DC opens capacitor with no initial charge assumption, and shorts the inductor',()=>{
  const r=ok(solve([src(10),C('c',.001),L('l',.2),V('cap'),V('ind'),A(),R('r',100)],['s.p c.a cap.p i.p','c.b cap.n','i.n l.a ind.p','l.b r.a ind.n','s.n r.b']));
  open(r.cap);near(r.ind.value,0);near(r.i.value,.1);
});
test('power off clears every reading and preserves wiring and settings',()=>{
  const state=bench([sine(1),scope(),A()],['s.p sc.a+','s.n sc.a-'],'ac');
  state.power=false;const original=JSON.stringify(state),r=evaluateBench(state);assert.equal(r.status,'off');assert.equal(r.readings.i.value,null);assert.equal(r.readings.sc.channels.A.status,'off');assert.equal(JSON.stringify(state),original);
});
test('placed unpatched modules do not break a working bench; no source prompts action',()=>{
  const r=ok(solve([src(),V(),R('unused',1000),L('free',.1),C('unused-c',1e-6),A(),scope(),sine(3,0,'inactive')],['s.p v.p','s.n v.n']));
  near(r.v.value,12);open(r.i);open(r.sc.channels.A);
  const empty=solve([V()],[]);open(ok(empty).v);assert.match(empty.message,/supply/i);
});
test('parallel ideal ammeter across supply and direct shorts fail, not a made-up immense current',()=>{
  const r=solve([src(),V(),A()],['s.p i.p v.p','s.n i.n v.n']);assert.equal(r.status,'error');assert.equal(r.readings.i.status,'error');assert.equal(r.readings.i.value,null);assert.match(r.message,/loop|short/i);
  const short=solve([src()],['s.p s.n']);assert.equal(short.status,'error');assert.match(short.message,/short/i);
});
test('inactive source is suppressed in the other analysis mode',()=>{
  const c=[sine(5,10),src(12,'dc'),V(),R('r',20)];
  const w=['s.p dc.n','dc.p v.p r.a','s.n r.b v.n'];
  let r=ok(solve(c,w,'dc'));near(r.v.value,12);r=ok(solve(c,w,'ac'));near(r.v.value,5);near(r.v.phase,10);
});
test('duplicate module IDs, dangling wire endpoints, invalid values and frequencies give fixable errors',()=>{
  for(const b of [
    bench([src(),src()],[]),
    bench([src()],['s.p absent.a']),
    bench([src(),R('r',0)],[]),
    bench([sine()],[],'ac',0),
    bench([src(),part('switch','switch',{closed:'false'})],[]),
  ]){const r=evaluateBench(b);assert.equal(r.status,'error');assert.ok(r.message.length);}
});
test('parallel passive resistor and ideal voltmeter share nodes without loading; same real net is zero even with probes reversed',()=>{
  const r=ok(solve([src(),R('r',1000),V('same'),V('actual')],['s.p r.a actual.p same.p same.n','s.n r.b actual.n']));
  near(r.same.value,0);near(r.actual.value,12);
});
test('unnamed special-looking IDs are handled as own keys',()=>{
  const b=bench([src(),part('__proto__','voltmeter')],['s.p __proto__.p','s.n __proto__.n']);assert.equal(ok(evaluateBench(b)).__proto__.value,12);
});
test('load bank: all 8 selector combinations deliver 0–35 mA in 5 mA steps at 22 V',()=>{
  const conns=['s.p i.p','i.n bank.a v.p','s.n bank.b v.n'];
  for(let mask=0;mask<8;mask++){
    const bank=part('bank','load-bank',{s1:!!(mask&1),s2:!!(mask&2),s3:!!(mask&4)});
    const result=solve([src(22),A(),V(),bank],conns); const r=ok(result);
    near(r.v.value,22);near(r.i.value,.005*mask);
    if(mask) near(result.solution.branches.bank,.005*mask);
    else assert.equal(Object.hasOwn(result.solution.branches,'bank'),false);
  }
});
test('unpatched load bank defaults to open and does not invent common mode; AC is resistive',()=>{
  const openBank=part('bank','load-bank');
  let r=ok(solve([src(12),V(),openBank],['s.p bank.a v.p','bank.b v.n']));open(r.v);
  const liveBank=part('bank','load-bank',{s3:true});
  r=ok(solve([sine(11,30),A(),liveBank],['s.p i.p','i.n bank.a','s.n bank.b'],'ac',500));
  near(r.i.value,.01);near(r.i.phase,30);
});
