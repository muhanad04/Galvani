import test from 'node:test';
import assert from 'node:assert/strict';
import {FIXTURES} from '../app/fixtures.mjs';
import {evaluateBench} from '../app/engine.mjs';
import {rowsFromReading,compareReadings} from '../app/evidence.mjs';
import {parseFile} from '../app/model.mjs';
import {benchRevisionKey,captureObservation,readingKey,measuredPoints,notebookJSON,parseNotebook,observationBench} from '../app/notebook26-data.mjs';
const run='00000000000000000000000000000001',other='00000000000000000000000000000002';
const loaded=(id='commission')=>({...FIXTURES.find(x=>x.id===id).make(),power:true,name:'Lab 1'});
const shot=(n,board,sourceRun=run)=>captureObservation({n,run:sourceRun,revision:n,name:board.name,board,rows:rowsFromReading(board,evaluateBench(board)),at:'2026-12-18T08:38:00.000Z'});
function sweep(){
  const base=loaded();
  return [[true,true],[true,false],[false,true]].map(([s2,s3],i)=>shot(i+1,{...base,components:base.components.map(p=>p.id==='RL1'?{...p,params:{...p.params,s2,s3}}:p)}));
}
test('run and terminal identity matter; rename and legitimate setting changes do not break comparisons',()=>{
  const [a,b]=sweep(),divider=shot(4,loaded('divider'),other);
  assert.equal(compareReadings(a,{...b,name:'Renamed'}).length,3);
  assert.deepEqual(compareReadings(b,divider),[]);
  assert.equal(compareReadings(b,{...divider,run}).length,0);
  assert.notEqual(benchRevisionKey(a.board),benchRevisionKey(b.board));
  assert.equal(benchRevisionKey(a.board),benchRevisionKey({...a.board,name:'Renamed'}));
});
test('measured XY aligns each amp/watt pair in the same actual capture',()=>{
  const samples=sweep(),current=readingKey(samples[0].rows.find(r=>r.unit==='A')),power=readingKey(samples[0].rows.find(r=>r.unit==='W'));
  const {points,missing}=measuredPoints([...samples,shot(4,loaded('divider'),other)],run,current,power);
  assert.equal(missing,0);
  assert.deepEqual(points.map(p=>[Math.round(p.x*1000),Math.round(p.y*1000)]),[[35,770],[15,330],[25,550]]);
  for(let i=1;i<points.length;i++)assert.ok(Math.abs((points[i].y-points[0].y)/(points[i].x-points[0].x)-22)<1e-10);
  const subset=[samples[0],{...samples[1],rows:samples[1].rows.filter(r=>r.unit!=='W')},samples[2]];
  assert.deepEqual(measuredPoints(subset,run,current,power).points.map(p=>p.capture),[1,3]);
  assert.equal(measuredPoints(subset,run,current,power).missing,1);
});
test('notebook round-trips observables and axes; export selected capture as legacy-compatible bench',()=>{
  const samples=sweep(),x=readingKey(samples[0].rows.find(r=>r.unit==='A')),y=readingKey(samples[0].rows.find(r=>r.unit==='W'));
  const payload=notebookJSON(samples,{capture:2,x,y}),restored=parseNotebook(payload);
  assert.deepEqual(restored.view,{capture:2,x,y});
  assert.deepEqual(restored.captures[1].rows,samples[1].rows);
  assert.equal(parseFile(observationBench(restored.captures[1])).components.find(p=>p.id==='RL1').params.s3,false);
  const invalid=JSON.parse(payload);invalid.captures[1].rows[0].unit='A';
  assert.throws(()=>parseNotebook(JSON.stringify(invalid)),/incompatible units/);
  assert.throws(()=>parseNotebook(observationBench(samples[0])),/notebook file/);
});
test('two scope channels and AC power with blank PF unit round-trip independently',()=>{
  for(const id of ['rc','wattmeter']){
    const s=shot(1,loaded(id)),p=JSON.parse(notebookJSON([s],{})),restored=parseNotebook(JSON.stringify(p));
    assert.deepEqual(restored.captures[0].rows,s.rows);
  }
});
