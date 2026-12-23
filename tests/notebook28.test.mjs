import test from 'node:test';
import assert from 'node:assert/strict';
import packageInfo from '../package.json' with {type:'json'};
import {FIXTURES} from '../app/fixtures.mjs';
import {evaluateBench} from '../app/engine.mjs';
import {rowsFromReading} from '../app/evidence.mjs';
import {captureObservation,notebookJSON,parseNotebook,readingProducer} from '../app/notebook26-data.mjs';
function capture(id='divider',producer){
  const board={...FIXTURES.find(x=>x.id===id).make(),power:true};
  const rows=rowsFromReading(board,evaluateBench(board));
  return captureObservation({
    n:1,run:'00000000000000000000000000000001',revision:1,name:board.name,board,
    rows:producer?rows.map(r=>({...r,producer})):rows
  });
}

test('new records use the producing package build and the engine mode of an actual solved circuit',()=>{
  for(const [id,model] of [['divider','dc-linear-mna'],['rc','ac-linear-phasor-mna']]){
    const fixture={...FIXTURES.find(x=>x.id===id).make(),power:true};
    const producer=readingProducer(evaluateBench(fixture));
    assert.deepEqual(producer,{build:packageInfo.version,model});
    const archive=parseNotebook(notebookJSON([capture(id,producer)],{}));
    assert.deepEqual(archive.captures[0].rows.map(r=>r.producer),rowsFromReading(fixture,evaluateBench(fixture)).map(()=>producer));
  }
  assert.deepEqual(readingProducer({status:'ready'}),{build:packageInfo.version});
});

test('a V1 archive without producer remains unknown and its stored number is not recalculated',()=>{
  const sample=capture();
  sample.rows[0].value=5.875; // intentionally differs from the fixture's 6 V
  const legacy=JSON.parse(notebookJSON([sample],{}));
  assert.equal(legacy.version,1);
  assert.ok(!('producer' in legacy.captures[0].rows[0]));
  const restored=parseNotebook(JSON.stringify(legacy));
  assert.equal(restored.captures[0].rows[0].value,5.875);
  const backup=JSON.parse(notebookJSON(restored.captures,restored.view));
  assert.equal(backup.captures[0].rows[0].value,5.875);
  assert.ok(!('producer' in backup.captures[0].rows[0]));
});

test('a historical producer stays unchanged, including a recognized ID from a different build',()=>{
  const archived={build:'9.5.0-beta.2+abc',model:'experimental-iterative-mna'};
  const b=capture('divider',archived);
  const payload=notebookJSON([b],{});
  const restored=parseNotebook(payload);
  assert.deepEqual(restored.captures[0].rows[0].producer,archived);
  assert.deepEqual(JSON.parse(notebookJSON(restored.captures,restored.view)).captures[0].rows[0].producer,archived);
  const malformed=JSON.parse(payload);
  malformed.captures[0].rows[0].producer={build:{bogus:true},model:'bad model name'};
  const row=parseNotebook(JSON.stringify(malformed)).captures[0].rows[0];
  assert.equal(row.value,b.rows[0].value);
  assert.ok(!('producer' in row));
});
