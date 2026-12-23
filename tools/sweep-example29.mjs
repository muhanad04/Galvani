/** Regenerate the bundled example with the current build. Run: node tools/sweep-example29.mjs */
import {mkdirSync,writeFileSync} from 'node:fs';
import {FIXTURES} from '../app/fixtures.mjs';
import {parseState} from '../app/model.mjs';
import {prepareSweep29} from '../app/sweep29-engine.mjs';
import {sweepCSV29,sweepJSON29} from '../app/sweep29-export.mjs';
import {sweepSVG29} from '../app/sweep29-chart.mjs';
const path=new URL('../examples/parameter-sweep/',import.meta.url);
const bench=parseState(FIXTURES.find(f=>f.id==='ac3-delta').make());
const prepared=prepareSweep29(bench,{parameterKey:'PS1.voltage',
  traceKeys:['sum-watts','WM1.P','WM2.P'],start:12,stop:24,count:13,spacing:'linear'});
const result={...prepared,points:[...prepared.points],createdAt:new Date().toISOString()};
mkdirSync(path,{recursive:true});
for(const [file,data] of [
  ['delta-power.galvani-sweep.json',sweepJSON29(result)],
  ['delta-power.csv',sweepCSV29(result)],
  ['delta-power.svg',sweepSVG29(result)]
])writeFileSync(new URL(file,path),data);
