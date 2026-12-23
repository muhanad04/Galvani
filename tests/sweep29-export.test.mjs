import assert from 'node:assert/strict';
import test from 'node:test';
import {FIXTURES} from '../app/fixtures.mjs';
import {GALVANI_BUILD} from '../app/notebook26-data.mjs';
import {SWEEP_ARCHIVE_FORMAT,SWEEP_ARCHIVE_LIMIT,SWEEP_CSV_HEADER,sweepCSV29,sweepJSON29,parseSweepJSON29} from '../app/sweep29-export.mjs';

const now='2026-12-18T10:45:03.067Z';
const openReason='No reading, \n"check probe"';
const exact=-1.0000000000000002;
function record(){
  const board={...FIXTURES.find(f=>f.id==='divider').make(),power:true};
  return {board,createdAt:now,
    parameter:{key:'V1.voltage',label:'Supply voltage, signed',unit:'V'},
    traces:[
      {key:'VM1.V',label:'VM1 differential voltage',unit:'V'},
      {key:'PF',label:'  =trace',unit:''}
    ],
    config:{parameterKey:'V1.voltage',traceKeys:['VM1.V','PF'],start:2,stop:4,count:3,spacing:'linear'},
    points:[
      {x:2,readings:[{value:exact,status:'ok',reason:null},{value:0,status:'ok',reason:null}]},
      {x:3,readings:[{value:null,status:'open',reason:openReason},{value:null,status:'overrange',reason:'@range label'}]},
      {x:4,readings:[{value:null,status:'error',reason:'Singular solve'},{value:-0.125,status:'ok',reason:null}]}
    ]
  };
}
function sevenRows(text){
  // Minimal independent RFC 4180 reader, including delimiters within quoted fields.
  const rows=[];let row=[],value='',quoted=false;
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(c==='"'){
      if(quoted&&text[i+1]==='"'){value+='"';i++;}else quoted=!quoted;
    }else if(!quoted&&c===','){row.push(value);value='';}
    else if(!quoted&&c==='\r'&&text[i+1]==='\n'){
      row.push(value);rows.push(row);row=[];value='';i++;
    }else value+=c;
  }
  assert.ok(!quoted&&!row.length&&!value);
  return rows;
}

test('rectangular CSV preserves signed SI digits, null gaps/status, formula-safe text and RFC 4180 escaping',()=>{
  const input=record();
  const flat=sweepCSV29(input);
  assert.ok(flat.startsWith(SWEEP_CSV_HEADER+'\r\n'));
  const [fields,...rows]=sevenRows(flat);
  assert.equal(rows.length,6);
  assert.ok(rows.every(row=>row.length===fields.length));
  const r=rows.map(row=>Object.fromEntries(fields.map((key,i)=>[key,row[i]])));
  assert.deepEqual(r.map(x=>x.sample_index),['1','1','2','2','3','3']);
  assert.deepEqual(r.map(x=>x.value_si),[String(exact),'0','','','','-0.125']);
  assert.deepEqual(r.map(x=>x.status),['ok','ok','open','overrange','error','ok']);
  assert.equal(r[2].reason,openReason);
  assert.equal(r[3].reason,"'@range label");
  assert.equal(r[1].trace_quantity,"'  =trace");
  assert.equal(r[1].trace_unit,'1');
  assert.ok(r.every(x=>x.producing_build===GALVANI_BUILD&&x.created_at_utc===now));
  assert.equal(input.board.power,true);
});

test('JSON is a versioned fixed-result exhibit with a separate, de-energized replay setup',()=>{
  const input=record();
  const doc=JSON.parse(sweepJSON29(input));
  assert.equal(doc.format,SWEEP_ARCHIVE_FORMAT);
  assert.equal(doc.version,1);
  assert.equal(doc.build,GALVANI_BUILD);
  assert.equal(doc.board.power,false);
  assert.equal(doc.provenance.kind,'simulated');
  assert.equal(doc.provenance.method,'independent-steady-state-solves');
  assert.equal(doc.provenance.calibration,'not-applicable-to-simulation');
  assert.equal(doc.provenance.uncertainty,'not-estimated');
  assert.equal(doc.provenance.replay,'explicit-new-run');
  assert.deepEqual(doc.config,input.config);
  assert.deepEqual(doc.points,input.points);
  assert.deepEqual(doc.board.wires,input.board.wires);
  assert.notEqual(doc.board,input.board);
  assert.equal(input.board.power,true);
});
test('a passive archive import does not rerun, relabel the producing build, or erase a missing reading',()=>{
  const doc=JSON.parse(sweepJSON29(record()));
  doc.build='2.9.1-test+historical';
  doc.points[0].readings[0].value=-12.345678901234567;
  const restored=parseSweepJSON29(JSON.stringify(doc));
  assert.equal(restored.points[0].readings[0].value,doc.points[0].readings[0].value);
  assert.equal(restored.points[1].readings[0].value,null);
  assert.equal(restored.points[1].readings[0].reason,openReason);
  assert.equal(restored.build,doc.build);
  assert.deepEqual(JSON.parse(sweepJSON29(restored)),doc);
});

test('sweep archive bounds and shape checks reject corrupted datasets without replacing data',()=>{
  const input=record();
  const encoded=sweepJSON29(input);
  const bad=fn=>{const a=JSON.parse(encoded);fn(a);return JSON.stringify(a)};
  assert.throws(()=>parseSweepJSON29('x'.repeat(SWEEP_ARCHIVE_LIMIT+1)),/too large/);
  assert.throws(()=>parseSweepJSON29(bad(d=>{d.format='project-galvani-board'})),/sweep archive/);
  assert.throws(()=>parseSweepJSON29(bad(d=>{d.points[0].readings[0].value=null})),/value or status/);
  assert.throws(()=>parseSweepJSON29(bad(d=>{d.points[1].readings[0].value=0})),/value or status/);
  assert.throws(()=>parseSweepJSON29(bad(d=>{d.points[1].x=d.points[0].x})),/sample/);
  assert.throws(()=>parseSweepJSON29(bad(d=>{d.traces[1].key=d.traces[0].key})),/unique/);
  assert.throws(()=>parseSweepJSON29(bad(d=>{d.config.count=202})),/configuration/);
  assert.throws(()=>parseSweepJSON29(bad(d=>{d.provenance.kind='hardware'})),/provenance/);
});

test('bounded core iterables and AC mode use the same passive export contract',()=>{
  const source=record();
  const board={...FIXTURES.find(f=>f.id==='rc').make(),power:true};
  const points=source.points;
  source.board=board;
  source.points=(function*(){yield* points})();
  const doc=parseSweepJSON29(sweepJSON29(source));
  assert.equal(doc.provenance.model,'single-frequency-ac-phasor');
  assert.equal(doc.board.power,false);
  assert.deepEqual(doc.points,points);
});

test('archive and long CSV agree for a real three-phase board across 13 independent operating points',async()=>{
  const {readFile}=await import('node:fs/promises');
  const {parseFile}=await import('../app/model.mjs');
  const {prepareSweep29}=await import('../app/sweep29-engine.mjs');
  const bench=await readFile(new URL('../examples/three-phase-28/unbalanced-delta.galvani.json',import.meta.url),'utf8');
  const setup=prepareSweep29(parseFile(bench),{
    parameterKey:'PS1.voltage',traceKeys:['WM1.P','WM2.P','sum-watts'],start:12,stop:24,count:13,spacing:'linear'
  });
  const result={...setup,points:[...setup.points],createdAt:now};
  const archive=parseSweepJSON29(sweepJSON29(result));
  const [header,...rows]=sevenRows(sweepCSV29(result));
  assert.equal(rows.length,39);
  for(let i=0;i<archive.points.length;i++){
    const sample=archive.points[i];
    assert.ok(Math.abs(sample.readings[2].value-sample.x**2*(1/12+1/24+1/48))<1e-10);
    for(let j=0;j<archive.traces.length;j++){
      const r=rows[i*3+j],trace=archive.traces[j],reading=sample.readings[j];
      assert.equal(r[header.indexOf('trace_key')],trace.key);
      assert.equal(Number(r[header.indexOf('value_si')]),reading.value);
    }
  }
});

test('phase exports in SI radians while archived native degrees remain available for exact setup replay',()=>{
  const r=record();
  r.parameter={key:'AC1.phase',label:'Source phase',unit:'°'};
  r.config={...r.config,parameterKey:r.parameter.key,start:-90,stop:90};
  r.points.forEach((p,i)=>{p.x=-90+i*90});
  const [h,...rows]=sevenRows(sweepCSV29(r));
  assert.equal(rows[0][h.indexOf('parameter_unit')],'rad');
  assert.deepEqual(rows.map(x=>Number(x[h.indexOf('parameter_value_si')])),[-Math.PI/2,-Math.PI/2,0,0,Math.PI/2,Math.PI/2]);
  const archive=parseSweepJSON29(sweepJSON29(r));
  assert.equal(archive.parameter.unit,'°');
  assert.deepEqual(archive.points.map(x=>x.x),[-90,0,90]);
});
