import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {parseSweepJSON29,sweepCSV29} from '../app/sweep29-export.mjs';
import {prepareSweep29} from '../app/sweep29-engine.mjs';

test('bundled delta sweep retains its original values and reproduces the exact measurements',()=>{
  const read=name=>readFileSync(new URL('../examples/parameter-sweep/'+name,import.meta.url),'utf8');
  const result=parseSweepJSON29(read('delta-power.galvani-sweep.json'));
  assert.equal(result.board.power,false);
  assert.equal(result.points.length,13);
  assert.equal(result.traces[0].key,'sum-watts');
  for(const row of result.points){
    assert.equal(row.readings[0].status,'ok');
    assert.ok(Math.abs(row.readings[0].value-row.x**2*(1/12+1/24+1/48))<1e-11);
  }
  assert.deepEqual([...prepareSweep29(result.board,result.config).points],result.points);
  assert.equal(sweepCSV29(result),read('delta-power.csv'));
});
