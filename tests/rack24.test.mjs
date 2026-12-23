import test from 'node:test';
import assert from 'node:assert/strict';
import { BAYS, toRack,toFree, moveRackPart, addRackPart } from '../app/rack24.mjs';
import { parseState, parseFile, renderFile, addPart, makeEmpty, makeHistory, removePart } from '../app/model.mjs';
import { FIXTURES } from '../app/fixtures.mjs';
import { STEP_BOARDS } from '../app/step23-fixtures.mjs';
import { evaluateBench } from '../app/engine.mjs';
const fixture=k=>parseState(FIXTURES.find(f=>f.id===k).make());
const add=(s,t,i)=>addRackPart(s,t,i,addPart).state;
test('rack centers include three short middle bays with unique addresses',()=>{
 assert.deepEqual(BAYS.map(x=>x.code),['A1','A2','A3','B1','B2','B3','C1','C2','C3']);assert.ok(BAYS[3].h<BAYS[0].h&&BAYS[3].h<BAYS[6].h);
});
test('all supplied linear boards can mount; netlist and measurements do not depend on geometry',()=>{
 for(const f of [...FIXTURES,...STEP_BOARDS]){
  const supplied=parseState(f.make()),free=supplied.layout==='rack'?toFree(supplied):supplied;
  const originalRack=toRack(supplied),repacked=toRack(free);
  for(const r of [originalRack,repacked]){
   assert.equal(new Set(r.components.map(p=>p.slot)).size,free.components.length,f.id);
   assert.deepEqual(r.wires,free.wires,f.id);
   assert.deepEqual(evaluateBench({...r,power:true}),evaluateBench({...free,power:true}),f.id);
   assert.deepEqual(toFree(r).components,free.components,f.id);
  }
 }
});
test('full-height fit and rejection leave a valid full rack; adding a tenth never deletes anything',()=>{
 let s=toRack(makeEmpty());for(const b of BAYS)s=add(s,b.row===1?'resistor':'dc-source',b.i);
 assert.throws(()=>add(s,'ground'),/nine bays/);const w=s.components.find(c=>c.slot===0);assert.throws(()=>moveRackPart(s,w.id,4),/half-height/);
 let x=toRack(makeEmpty());assert.throws(()=>add(x,'scope',3),/half-height/);x=add(x,'scope',0);assert.throws(()=>add(x,'scope',0),/occupied/);
});
test('nine-piece packing reserves six wide spaces even if all three short modules are inserted first',()=>{
 let s=makeEmpty();for(const t of ['ground','resistor','switch','scope','dc-source','load-bank','wattmeter','three-phase-source','induction-motor'])s=addPart(s,t).state;
 const r=toRack(s);assert.equal(r.components.length,9);assert.ok(['ground','resistor','switch'].every(t=>[3,4,5].includes(r.components.find(c=>c.type===t).slot)));
});
test('rack swap, dismantle and undo retain identity, surviving cables, and the measured divider',()=>{
 const s=toRack(fixture('divider')),h=makeHistory(s),a=s.components.find(c=>c.id==='R1'),b=s.components.find(c=>c.id==='R2');
 h.set(moveRackPart(s,a.id,b.slot));assert.equal(h.current.components.find(c=>c.id===b.id).slot,a.slot);assert.deepEqual(h.current.wires,s.wires);
 assert.equal(evaluateBench({...h.current,power:true}).readings.VM1.value,6);h.set(removePart(h.current,a.id));assert.ok(h.current.wires.every(w=>w.from.id!==a.id&&w.to.id!==a.id));
 h.undo();h.undo();assert.deepEqual(h.current,s);
});
test('save/load retains slot identities, free poses and leads, never energization',()=>{
 const s=toRack(fixture('divider')),q=moveRackPart(s,'VM1',8),round=parseFile(renderFile({...q,power:true}));assert.deepEqual(round,{...q,power:false});assert.deepEqual(toFree(round).components,fixture('divider').components);
});
test('invalid persisted slot values never silently repack or discard modules',()=>{
 let s=toRack(fixture('divider'));for(const bad of [-1,9,'3',null])assert.throws(()=>parseState({...s,components:s.components.map((p,i)=>i===0?{...p,slot:bad}:p)}),/bay/);
 assert.throws(()=>parseState({...s,components:s.components.map(c=>({...c,slot:0}))}),/occupied/);
});
test('old free files preserve poses and arbitrary topology instead of truncating to nine',()=>{
 let s=makeEmpty();for(let i=0;i<10;i++)s=addPart(s,'resistor').state;const r=parseFile(renderFile(s));assert.deepEqual(s,r);assert.throws(()=>toRack(r),/nine/);
 let big=makeEmpty();for(let i=0;i<7;i++)big=addPart(big,'scope').state;assert.throws(()=>toRack(big),/six full-height/);
});
