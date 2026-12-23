import test from 'node:test';
import assert from 'node:assert/strict';
import {rowsFromReading,evidenceCSV,compareReadings,evidenceTrends} from '../app/evidence.mjs';
import {FIXTURES} from '../app/fixtures.mjs';
import {evaluateBench} from '../app/engine.mjs';
test('session evidence is measured SI and reports both wired differential channels',()=>{
 const fixture=FIXTURES.find(x=>x.id==='rc').make();
 const board={...fixture,power:true};
 const rows=rowsFromReading(board,evaluateBench(board));
 assert.equal(rows.length,2);
 assert.deepEqual(rows.map(r=>r.channel),['A','B']);
 assert.deepEqual(rows.map(r=>r.mode),['AC RMS','AC RMS']);
 assert.ok(Math.abs(rows[1].value-Math.sqrt(12.5))<1e-10);
 assert.ok(Math.abs(rows[1].phase+45)<1e-10);
 assert.deepEqual(rowsFromReading(fixture,evaluateBench(fixture)),[]);
});
test('live comparison distinguishes changes in matched values from incomparable signals',()=>{
 const r={instrument:'VM1',channel:'',mode:'DC',frequency:null,value:5,unit:'V'};
 const before={run:'one',name:'Bench A',rows:[r]};
 const after={run:'one',name:'Bench A',rows:[{...r,value:100/21,inputResistance:10000000}]};
 assert.ok(Math.abs(compareReadings(before,after)[0].delta-(-5/21))<1e-12);
 assert.equal(compareReadings(before,{...after,name:'Bench B'}).length,1);
 assert.deepEqual(compareReadings(before,{...after,run:'other'}),[]);
 assert.deepEqual(compareReadings(before,{...after,rows:[{...r,mode:'AC RMS',frequency:50}]}),[]);
});
test('capture graph compares only matching conventions and labels skipped captures',()=>{
 const r={instrument:'VM1',channel:'',mode:'DC',frequency:null,value:5,unit:'V'};
 const plot=evidenceTrends([
   {n:1,run:'one',name:'Load',rows:[r]},
   {n:2,run:'one',name:'Load',rows:[{...r,mode:'AC RMS',frequency:50}]},
   {n:3,run:'one',name:'Load',rows:[{...r,value:100/21}]}
 ]);
 assert.equal(plot.length,1);
 assert.deepEqual(plot[0].points,[{capture:1,value:5},{capture:3,value:100/21}]);
});
test('captured AC power stays in W, var and VA, not labelled RMS watts',()=>{
 const s={...FIXTURES.find(x=>x.id==='wattmeter').make(),power:true};
 const rows=rowsFromReading(s,evaluateBench(s));
 assert.deepEqual(rows.map(r=>[r.channel,r.unit,r.mode]),[
   ['P','W','AC power'],['Q','var','AC power'],['S','VA','AC power'],['PF','','AC power']]);
 assert.ok(Math.abs(rows[0].value-.25)<1e-10);
});
test('CSV preserves SI values, blanks undefined values, and escapes a formula-like custom bench name',()=>{
 const csv=evidenceCSV([{n:1,name:'=LAB("x")',rows:[{instrument:'VM1',channel:'',mode:'DC',frequency:null,value:-4.761904,unit:'V',phase:null,inputResistance:1e7}]}]);
 assert.match(csv,/value_SI/);
 assert.ok(csv.includes(`"\'=LAB(""x"")"`));
 assert.ok(csv.includes('"DC",,-4.761904,"V",,10000000'));
 assert.ok(csv.endsWith('\r\n'));
});
