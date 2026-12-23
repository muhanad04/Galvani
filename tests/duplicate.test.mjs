import test from 'node:test';
import assert from 'node:assert/strict';
import {makeEmpty,addPart,updatePart,rotatePart,connectLead,duplicatePart,disconnectPart} from '../app/model.mjs';
import {addRackPart,toRack} from '../app/rack24.mjs';

test('a duplicate has its own ID and settings, and no leads',()=>{
  let s=addPart(makeEmpty(),'resistor',100,100).state;
  s=addPart(s,'dc-source',400,100).state;
  s=rotatePart(updatePart(s,'R1',{resistance:4700}),'R1');
  s=connectLead(s,{id:'R1',pin:'a'},{id:'V1',pin:'p'});
  const {state,id}=duplicatePart(s,'R1');
  assert.equal(id,'R2');
  const [a,b]=['R1','R2'].map(x=>state.components.find(c=>c.id===x));
  assert.equal(b.params.resistance,4700);assert.equal(b.rotation,90);
  assert.notEqual(b.params,a.params);assert.notDeepEqual([a.x,a.y],[b.x,b.y]);
  assert.equal(state.wires.length,1);assert.equal(s.components.length,2);
});
test('in the rack a duplicate takes a compatible empty bay',()=>{
  const create=(s,type)=>addRackPart(s,type,undefined,addPart);
  let s=toRack(updatePart(addPart(makeEmpty(),'dc-source',100,100).state,'V1',{voltage:9}));
  const next=duplicatePart(s,'V1',create),copy=next.state.components.find(c=>c.id===next.id);
  assert.equal(copy.params.voltage,9);assert.ok(![3,4,5].includes(copy.slot));assert.notEqual(copy.slot,s.components[0].slot);
  s=next.state;while(s.components.length<6)s=duplicatePart(s,'V1',create).state;
  assert.throws(()=>duplicatePart(s,'V1',create),/No compatible bay/);
});
test('disconnecting a module removes only its own leads',()=>{
  let s=makeEmpty();for(const x of [100,400,700])s=addPart(s,'resistor',x,100).state;
  s=connectLead(connectLead(s,{id:'R1',pin:'b'},{id:'R2',pin:'a'}),{id:'R2',pin:'b'},{id:'R3',pin:'a'});
  const next=disconnectPart(s,'R1');
  assert.equal(next.wires.length,1);assert.equal(next.components.length,3);
});
