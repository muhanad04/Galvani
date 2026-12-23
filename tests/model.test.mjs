import test from 'node:test';
import assert from 'node:assert/strict';
import {FIXTURES} from '../app/fixtures.mjs';
import {evaluateBench} from '../app/engine.mjs';
import {addPart,connectLead,makeEmpty,makeHistory,movePart,parseFile,parseState,renderFile,removePart,rotatePart,updatePart} from '../app/model.mjs';
const ex=id=>FIXTURES.find(x=>x.id===id).make();
const v=s=>evaluateBench({...s,power:true}).readings.VM1.value;
test('every example is editable and opens with supply off',()=>{
  for(const f of FIXTURES){
    const s=parseState(f.make());assert.equal(s.power,false);
    assert.deepEqual(parseFile(renderFile({...s,power:true})),s);
  }
});
test('moving and rotating do not change the wiring or the voltage',()=>{
  let s=parseState(ex('divider'));assert.equal(v(s),6);
  const wires=s.wires;const r=s.components.find(x=>x.id==='R2');
  s=movePart(s,'R2',r.x+20,r.y+20);s=rotatePart(s,'R2');
  assert.equal(s.components.find(x=>x.id==='R2').rotation,90);
  assert.equal(s.wires,wires);assert.equal(v(s),6);
  s=updatePart(s,'R2',{resistance:2000});assert.equal(v(s),8);
});
test('lead edits reject repeated or dangling endpoints and deletion removes attached leads',()=>{
  let s=parseState(ex('divider'));const w=s.wires[0];
  assert.throws(()=>connectLead(s,w.to,w.from),/already connected/);
  assert.throws(()=>connectLead(s,w.to,w.to),/different terminal/);
  assert.throws(()=>connectLead(s,w.to,{id:'Fake',pin:'g'}),/no longer/);
  s=removePart(s,'R2');
  assert.ok(s.wires.every(w=>w.from.id!=='R2'&&w.to.id!=='R2'));
  assert.doesNotThrow(()=>parseFile(renderFile(s)));
});
test('undo and redo restore board edits without uncommanded energization',()=>{
  const initial=parseState(ex('divider')),h=makeHistory(initial);
  h.set(updatePart(initial,'R2',{resistance:2000}));
  h.transient({...h.current,power:true});
  h.undo();assert.equal(h.current.power,true);assert.equal(v(h.current),6);
  h.redo();assert.equal(h.current.power,true);assert.equal(v(h.current),8);
  h.transient({...h.current,power:false});h.undo();assert.equal(h.current.power,false);
});
test('file errors and illegal parameters do not overwrite a healthy state',()=>{
  let s=makeEmpty();
  const a=addPart(s,'load-bank',40,80);s=a.state;assert.equal(a.id,'RL1');
  assert.throws(()=>updatePart(s,a.id,{s1:'yes'}),/must be on or off/);
  assert.throws(()=>parseFile('{"version":1}'),/Galvani bench file/);
  const bad=JSON.parse(renderFile(s));bad.board.components.push(bad.board.components[0]);
  assert.throws(()=>parseFile(JSON.stringify(bad)),/duplicate/);
  assert.equal(s.components[0].params.s1,false);
});
test('Galvani 2.0 voltmeters without input settings reopen as ideal in 2.1',()=>{
  const old=ex('divider'),m=old.components.find(part=>part.id==='VM1');
  m.params={};
  const board=parseFile(renderFile(old));
  assert.equal(board.components.find(part=>part.id==='VM1').params.loaded,false);
  assert.equal(v(board),6);
});
