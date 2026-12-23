import test from 'node:test';
import assert from 'node:assert/strict';
import {makeRelayBoard,readRelayBoard} from '../app/relay22-board.mjs';
import {makeMotorBoard,readMotorBoard} from '../app/motor22-board.mjs';
import {parseState,parseFile,renderFile,updatePart,connectLead} from '../app/model.mjs';
import {evaluateBench} from '../app/engine.mjs';
test('relay bench is saved as ordinary editable, de-energized board and follows real wiring',()=>{
  const s=parseFile(renderFile({...makeRelayBoard(),power:true}));
  assert.equal(s.power,false);
  assert.match(readRelayBoard(s).reason,/Turn on Bench power/);
  s.power=true;
  assert.deepEqual(readRelayBoard(s),{ready:true,supplyV:24,resistanceOhm:240,inductanceH:.24,switchId:'S1'});
  const r=evaluateBench(s);
  assert.equal(r.readings.OSC1.channels.A.value,0);
  const off=updatePart(s,'S1',{closed:false});
  assert.equal(readRelayBoard(off).ready,false);
  assert.equal(readRelayBoard(off,{allowOpen:true}).ready,true);
  const orphan={...s,wires:s.wires.filter(w=>w.id!=='W4')};
  assert.match(readRelayBoard(orphan).reason,/Connect scope A[+]/);
  const cross=connectLead(s,{id:'V1',pin:'p'},{id:'V1',pin:'n'});
  assert.match(readRelayBoard(cross).reason,/short/i);
});
test('edited relay coil remains a real R+L branch in steady AC mode',()=>{
  const s=parseState({name:'AC winding impedance',mode:'ac',frequency:50,components:[
    {id:'AC1',type:'ac-source',x:0,y:0,params:{rms:12}},
    {id:'AM1',type:'ammeter',x:0,y:0,params:{}},
    {id:'K1',type:'relay-coil',x:0,y:0,params:{resistance:240,inductance:.24}},
  ],wires:[{id:'W1',from:{id:'AC1',pin:'p'},to:{id:'AM1',pin:'p'}},
    {id:'W2',from:{id:'AM1',pin:'n'},to:{id:'K1',pin:'a'}},{id:'W3',from:{id:'K1',pin:'b'},to:{id:'AC1',pin:'n'}}]});
  const r=evaluateBench({...s,power:true});
  assert.equal(r.status,'ready',r.message);
  assert.ok(Math.abs(r.readings.AM1.value-12/Math.hypot(240,2*Math.PI*50*.24))<1e-10);
});
test('motor bench blocks an unpatched, crossed, powerless, or DC rig',()=>{
  const s=parseFile(renderFile(makeMotorBoard()));
  assert.equal(readMotorBoard(s).ready,false);
  s.power=true;
  assert.equal(readMotorBoard(s).ready,true);
  assert.match(readMotorBoard({...s,mode:'dc'}).reason,/board to AC/i);
  const bad={...s,wires:s.wires.map((w,i)=>i===0?{...w,to:{...w.to,pin:'b'}}:w)};
  assert.match(readMotorBoard(bad).reason,/crossed/i);
  assert.equal(readMotorBoard({...makeMotorBoard(false),power:true}).ready,false);
});
test('legacy induction-motor supply remains separate from other equipment',()=>{
  const s=makeMotorBoard();s.power=true;s.components.push({id:'VM1',type:'voltmeter',x:1,y:1,params:{}});
  const w=connectLead(s,{id:'PS1',pin:'a'},{id:'VM1',pin:'p'});
  assert.match(evaluateBench(w).message,/dedicated motor bench/i);
  assert.equal(evaluateBench(w).readings.VM1.status,'error');
});
