import {test} from 'node:test';
import assert from 'node:assert/strict';
import {TROUBLESHOOTING,decorateFaultResult,faultSolverState,encodeExercise,decodeExercise,observedRows,sessionReport} from '../app/faults22.mjs';
import {evaluateBench} from '../app/engine.mjs';
import {parseState,renderFile,parseFile} from '../app/model.mjs';

const [lead,fuse,range]=TROUBLESHOOTING;
const board=problem=>({...parseState(problem.board()),power:true});
const solve=(s,p,corrected=false,original)=>decorateFaultResult(s,evaluateBench(faultSolverState(s,p,corrected,original)),p,corrected);
test('hidden cable break alters topology and an actual replacement restores the experiment',()=>{
  const s=board(lead),broken=s.wires.find(w=>w.id==='W2');
  assert.equal(solve(s,lead,false,broken).readings.VM1.value,0);
  const rePatched={...s,wires:s.wires.map(w=>w===broken?structuredClone(w):w)};
  assert.equal(solve(rePatched,lead,false,broken).readings.VM1.value,6);
  assert.equal(solve(s,lead,true).readings.VM1.value,6);
  assert.equal(solve(s,lead,true,broken).readings.VM1.value,0);
  assert.deepEqual(parseFile(renderFile(s)).wires,s.wires);
});
test('blown fuse opens the current path, not just the display',()=>{
  const s=board(fuse);
  assert.deepEqual(observedRows(s,solve(s,fuse)),['AM1: 0 A','VM1: 0 V']);
  assert.deepEqual(observedRows(s,solve(s,fuse,true)),['AM1: 0.012 A','VM1: 12 V']);
});
test('over range does not change the circuit or falsely report zero',()=>{
  const s=board(range);
  assert.equal(faultSolverState(s,range),s);
  assert.equal(solve(s,range).readings.VM1.status,'overrange');
  assert.equal(solve(s,range).readings.VM1.value,null);
  assert.deepEqual(observedRows(s,solve(s,range)),['VM1: OL (over range)']);
  assert.deepEqual(observedRows(s,solve(s,range,true)),['VM1: 6 V']);
  const lower={...s,components:s.components.map(p=>p.id==='V1'?{...p,params:{voltage:4}}:p)};
  assert.equal(solve(lower,range).readings.VM1.value,2);
});
test('no powered observations when off and no answers leak to uncorrected reports or shared exercise files',()=>{
  const s={...board(range),power:false};
  assert.deepEqual(observedRows(s,solve(s,range)),[]);
  const exportFile=encodeExercise(lead,false,'First test the actual supply.');
  assert.ok(!exportFile.includes(lead.repair));
  assert.deepEqual(decodeExercise(exportFile),{exercise:lead.id,mode:'challenge',instructions:'First test the actual supply.'});
  assert.equal(decodeExercise(renderFile(s)),null);
  assert.throws(()=>decodeExercise(encodeExercise({id:'unknown'})));
  assert.throws(()=>decodeExercise(encodeExercise(lead,false,'x'.repeat(501))));
  const session={problem:lead,start:'2026-01-01T00:00:00Z',practice:false,notes:'My own measurement',captures:[],repaired:false,revealed:false};
  assert.ok(!sessionReport(session).includes(lead.repair));
  assert.ok(sessionReport(session).includes('My own measurement'));
  assert.ok(sessionReport({...session,repaired:true}).includes(lead.repair));
});
