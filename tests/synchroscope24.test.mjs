import test from 'node:test';import assert from 'node:assert/strict';
import {synchroscopeReading as read,wrapDegrees} from '../app/synchroscope24.mjs';
const near=(actual,expected,tol=1e-8)=>assert.ok(Math.abs(actual-expected)<tol,`expected ${expected}, got ${actual}`);
test('synchronous equal sources cancel at each corresponding terminal pair',()=>{let m=read();assert.deepEqual(m.magnitudes,[0,0,0]);assert.equal(m.direction,'steady');assert.equal(m.period,null)});
test('quarter-cycle and signed slip rotation',()=>{let r=read({slip:.25,elapsed:1});near(r.phase,90);near(r.period,4);near(r.genHz,50.25);for(const v of r.magnitudes)near(v,120*Math.SQRT2);assert.equal(read({slip:-.25,elapsed:1}).phase,-90)});
test('opposite phase sequence cannot be hidden by a zero phase-A indication',()=>{let m=read({sequence:'ACB'});near(m.magnitudes[0],0);near(m.magnitudes[1],120*Math.sqrt(3));near(m.magnitudes[2],120*Math.sqrt(3))});
test('voltage mismatch is independent of phase synchronization',()=>{for(const v of read({ratio:.9}).magnitudes)near(v,12);for(const v of read({angle:180}).magnitudes)near(v,240)});
test('generator off leaves no phase signal and the grid residual remains',()=>{let m=read({ratio:0,slip:.5,elapsed:25});assert.equal(m.phaseDefined,false);m.magnitudes.forEach(v=>near(v,120))});
test('continuous wrap and invalid controls',()=>{near(wrapDegrees(361),1);near(wrapDegrees(-361),-1);near(read({angle:-45,slip:.5,elapsed:20}).phase,-45);for(const op of [{ratio:-1},{sequence:'ABA'},{elapsed:-1},{gridHz:0},{slip:Infinity}])assert.throws(()=>read(op),RangeError)});
