import test from 'node:test';
import info from '../package.json' with {type:'json'};
import assert from 'node:assert/strict';
import {layoutSchematic,renderSVG} from '../app/schematic25-layout.mjs';
import {circuitTikz} from '../app/circuitikz25.mjs';
import {printSheets} from '../app/schematic25-print.mjs';
import {makeMotorBoard} from '../app/motor22-board.mjs';
import {MOTOR_RUN_DEFAULT} from '../app/motor22-settings.mjs';

const part=(id,type,params={})=>({id,type,params,x:180,y:240,rotation:0});
const link=(i,phase,resistor,pin)=>({id:'W'+i,from:{id:'PS1',pin:phase},to:{id:resistor,pin}});
const sceneText=s=>s.items.filter(i=>i.kind==='text').map(i=>i.text).join('\n');
const abc=(voltage=415,reverseSequence=true)=>({
 name:'Delta-load phase experiment',mode:'ac',frequency:60,power:false,
 components:[part('PS1','three-phase-source',{voltage,reverseSequence}),...['R1','R2','R3'].map(id=>part(id,'resistor',{resistance:125}))],
 wires:[link(1,'a','R1','a'),link(2,'b','R1','b'),link(3,'b','R2','a'),link(4,'c','R2','b'),link(5,'c','R3','a'),link(6,'a','R3','b')]
});
test('three-wire source export carries phase order, frequency, terminal voltage and only physical conductor groups',()=>{
 const s=layoutSchematic(abc());
 const text=sceneText(s);
 assert.match(text,/AC, 60 Hz/);
 assert.match(text,/415 V L-L RMS · ACB/);
 assert.match(text,/Three-phase terminals: A, B and C; no neutral terminal/);
 assert.deepEqual(s.threePhaseSources,[{id:'PS1',lineLineRms:415,sequence:'ACB',frequencyHz:60,basis:'patchboard',mode:'ac',terminals:['a','b','c']}]);
 assert.deepEqual(s.components.find(c=>c.id==='PS1').pins.map(p=>p.id),['a','b','c']);
 assert.equal(s.nets.length,3);
 assert.deepEqual(s.nets.map(n=>n.terminals.map(t=>t.id+':'+t.pin).sort()).sort(),[
  ['PS1:a','R1:a','R3:b'],
  ['PS1:b','R1:b','R2:a'],
  ['PS1:c','R2:b','R3:a']
 ]);
 const svg=renderSVG(s), tex=circuitTikz(s);
 const current='Galvani '+info.version.split('.').slice(0,2).join('.');
 assert.ok(svg.includes(current));assert.ok(tex.includes(current));
 assert.match(tex,/% Three-phase source PS1: 415 V L-L RMS; ACB; 60 Hz; ac; patchboard/);
 assert.match(tex,/415 V L-L RMS.*ACB/);
 assert.equal((tex.match(/^% net /gm)||[]).length,3);
 assert.doesNotMatch(tex,/% net .*PS1:[gn]/);
 assert.match(sceneText(printSheets(s)[0]),/415 V L-L RMS · ACB/);
});
test('a configured three-phase source is explicitly inactive when the ordinary board is in DC',()=>{
 const s=layoutSchematic({...abc(230,false),mode:'dc'});
 assert.match(sceneText(s),/230 V L-L RMS · ABC/);
 assert.match(sceneText(s),/Inactive in DC mode/);
 assert.doesNotMatch(sceneText(s),/60 Hz/);
 assert.deepEqual(s.threePhaseSources.map(x=>[x.mode,x.frequencyHz]),[['inactive',null]]);
 assert.match(circuitTikz(s),/ABC; inactive; inactive/);
});
test('the legacy motor figure uses motorRun voltage/frequency and ABC, never separate ordinary supply controls',()=>{
 const board=makeMotorBoard();board.mode='ac';board.frequency=50;
 board.components.find(c=>c.type==='three-phase-source').params={voltage:230,reverseSequence:true};
 board.motorRun={...MOTOR_RUN_DEFAULT,lineV:460,frequency:60,connection:'delta',mode:'slip',slipPercent:4};
 const s=layoutSchematic(board);
 assert.match(sceneText(s),/Three-phase AC, 60 Hz/);
 assert.match(sceneText(s),/460 V L-L RMS · ABC/);
 assert.match(sceneText(s),/Motor settings: 460 V RMS line-to-line · 60 Hz · 4 poles · Delta .* · 4% rotor slip/);
 assert.doesNotMatch(sceneText(s),/230 V|ACB|IEC RESISTOR/);
 assert.match(circuitTikz(s),/460 V L-L RMS; ABC; 60 Hz; ac; motorRun/);
 const open=layoutSchematic({...board,wires:[]});
 assert.match(sceneText(open),/Three-phase wiring only[\s\S]*Motor model inactive/);
});
