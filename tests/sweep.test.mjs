import test from 'node:test';
import assert from 'node:assert/strict';
import { FIXTURES } from '../app/fixtures.mjs';
import { sweepBench,sweepCSV } from '../app/sweep.mjs';

function rc(){
  const item=FIXTURES.find(p=>p.id==='rc').make();
  return {...item,power:true};
}
const f0=1/(2*Math.PI*.001);
const bounds={startHz:f0/10,stopHz:f0*10,points:61};
const near=(a,b,epsilon=1e-9)=>assert.ok(Math.abs(a-b)<epsilon,`${a} is not close to ${b}`);

test('Log sweep solves the RC cutoff without changing the board',()=>{
  const state=rc(),before=structuredClone(state);
  const {rows}=sweepBench(state,'OSC1',bounds),mid=rows[30];
  assert.deepEqual(state,before);
  assert.equal(rows.length,61);
  assert.equal(rows[0].frequencyHz,bounds.startHz);
  assert.equal(rows[60].frequencyHz,bounds.stopHz);
  for(let i=1;i<rows.length;i++)near(rows[i].frequencyHz/rows[i-1].frequencyHz,Math.pow(100,1/60));
  near(mid.frequencyHz,f0);near(mid.gainDb,-10*Math.log10(2));near(mid.phaseDegrees,-45);
  near(mid.inputRMS,5);near(mid.outputRMS,5/Math.SQRT2);
  assert.ok(rows.every(r=>r.status==='ok'));
});
test('High and low sweep values match the analytical phasor of the filter',()=>{
  const {rows}=sweepBench(rc(),'OSC1',bounds);
  for(const row of rows){
    const x=row.frequencyHz/f0;near(row.gainDb,-10*Math.log10(1+x*x));
    near(row.phaseDegrees,-Math.atan(x)*180/Math.PI);
  }
});
test('Unpatched channel is recorded as unresolved, not as a zero instrument',()=>{
  const s=rc();s.wires=s.wires.filter(w=>[w.from,w.to].every(p=>p.id!=='OSC1'||p.pin!=='b+'));
  const sw=sweepBench(s,'OSC1',bounds);const r=sw.rows[30];
  assert.equal(r.status,'unresolved');near(r.inputRMS,5);
  assert.equal(r.outputRMS,null);assert.equal(r.gainDb,null);assert.equal(r.phaseDegrees,null);
  const csv=sweepCSV(sw).split('\r\n');
  assert.equal(csv.length,63);
  assert.match(csv[31],/,,,[,]?unresolved$/);
  assert.equal(csv[31].split(',').length,6);
});
test('True zero input and true zero output produce no invented gain or phase',()=>{
  const wire=(id,a,b)=>({id,from:{id:'OSC1',pin:a},to:{id:'OSC1',pin:b}});
  for(const [a,b,status] of [['a+','a-','zero-input'],['b+','b-','zero-output']]){
    const s=rc();
    s.wires=s.wires.filter(w=>[w.from,w.to].every(p=>p.id!=='OSC1'||p.pin!==a));
    s.wires.push(wire('Wnew',a,b));
    const row=sweepBench(s,'OSC1',bounds).rows[30];
    assert.equal(row.status,status);
    assert.equal(row.gainDb,null);assert.equal(row.phaseDegrees,null);
    assert.equal(status==='zero-input'?row.inputRMS:row.outputRMS,0);
  }
});
test('Invalid ranges, missing scopes and de-energized or DC boards reject the request',()=>{
  const s=rc();assert.throws(()=>sweepBench(s,'missing',bounds),/oscilloscope/i);
  assert.throws(()=>sweepBench({...s,power:false},'OSC1',bounds),/power/i);
  assert.throws(()=>sweepBench({...s,mode:'dc'},'OSC1',bounds),/AC/i);
  assert.throws(()=>sweepBench(s,'OSC1',{startHz:1,stopHz:1}),/greater/i);
  assert.throws(()=>sweepBench(s,'OSC1',{startHz:0,stopHz:100}),/frequency/i);
  assert.throws(()=>sweepBench(s,'OSC1',{...bounds,points:122}),/121/i);
});
