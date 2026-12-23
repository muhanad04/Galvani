import assert from 'node:assert/strict';
import test from 'node:test';
import {analyzeConnections} from '../app/diagnostics23.mjs';
import {FIXTURES} from '../app/fixtures.mjs';
const part=(id,type,params={})=>({id,type,params});
const lead=(id,x,p,y,q)=>({id,from:{id:x,pin:p},to:{id:y,pin:q}});
const joins=(r,...keys)=>r.nets.some(n=>keys.every(k=>n.members.some(m=>m.id+'.'+m.pin===k)));
test('divider nets match board leads without falsely bridging a resistor',()=>{
  const r=analyzeConnections(FIXTURES.find(x=>x.id==='divider').make());
  assert.equal(r.leadCount,6);
  assert.ok(joins(r,'R1.b','R2.a','VM1.p'));
  assert.ok(joins(r,'GND1.g','V1.n','R2.b','VM1.n'));
  assert.equal(joins(r,'R1.a','R1.b'),false);
  assert.deepEqual(r.warnings,[]);
});
test('a closed switch joins two nets and grounded posts share reference independent of power',()=>{
  const components=[part('S1','switch',{closed:false}),part('GND1','ground'),part('GND2','ground'),part('R1','resistor')];
  const state={components,wires:[lead('W1','R1','a','S1','a'),lead('W2','S1','b','GND1','g')]};
  assert.ok(joins(analyzeConnections(state),'S1.b','GND2.g'));
  assert.equal(joins(analyzeConnections(state),'R1.a','GND2.g'),false);
  components[0].params.closed=true;
  const r=analyzeConnections(state);
  assert.ok(joins(r,'R1.a','S1.a','S1.b','GND2.g'));
  assert.ok(r.nets[0].links.some(l=>l.kind==='contact'&&l.id==='S1'));
  assert.deepEqual(r,analyzeConnections({...state,power:true}));
});
test('direct shorts and half-connected probes are flagged without declaring unsupported faults',()=>{
  const components=[part('V1','dc-source'),part('OSC1','scope'),part('R1','resistor')];
  const wires=[lead('W1','V1','p','V1','n'),lead('W2','V1','p','OSC1','a+')];
  const r=analyzeConnections({components,wires});
  assert.equal(r.warnings.length,2);
  assert.match(r.warnings[0].text,/Supply short: \+ and − share one net.*Remove the joining lead/);
  assert.match(r.warnings[1].text,/channel A: connect a lead to A−/);
  assert.equal(r.warnings[0].severity,'check');
  assert.ok(!r.warnings.some(x=>x.text.includes('channel B')));
});
test('net labels and membership do not depend on lead order',()=>{
  const s=FIXTURES.find(x=>x.id==='divider').make();
  const names=r=>r.nets.map(x=>[x.label,x.members]);
  assert.deepEqual(names(analyzeConnections(s)),names(analyzeConnections({...s,wires:[...s.wires].reverse(),components:[...s.components].reverse()})));
});

test('a generic line-to-line measurement may leave the third phase unplugged',()=>{
  const components=[part('PS1','three-phase-source'),part('R1','resistor'),part('VM1','voltmeter')];
  const wires=[lead('W1','PS1','a','R1','a'),lead('W2','PS1','b','R1','b'),lead('W3','PS1','a','VM1','p'),lead('W4','PS1','b','VM1','n')];
  const ac=analyzeConnections({mode:'ac',components,wires});
  assert.deepEqual(ac.warnings,[]);
  assert.ok(joins(ac,'PS1.a','R1.a','VM1.p'));
  assert.ok(joins(ac,'PS1.b','R1.b','VM1.n'));
  assert.ok(ac.nets.some(n=>n.members.length===1&&n.members[0].id==='PS1'&&n.members[0].pin==='c'));
  const dc=analyzeConnections({mode:'dc',components,wires});
  assert.deepEqual(dc.warnings.map(x=>x.id),['PS1']);
  assert.match(dc.warnings[0].text,/inactive in DC.*Select AC/);
});

test('phase-short diagnostic adapts to the joined pair and closed contacts',()=>{
  const components=[part('PS1','three-phase-source'),part('R1','resistor'),part('S1','switch',{closed:true})];
  const wires=[lead('W1','PS1','a','R1','a'),lead('W2','PS1','b','S1','a'),lead('W3','PS1','c','S1','b')];
  const closed=analyzeConnections({mode:'ac',components,wires});
  assert.deepEqual(closed.warnings.map(x=>x.severity),['check']);
  assert.match(closed.warnings[0].text,/B \/ C share one net.*open the switch/);
  components[2].params.closed=false;
  assert.deepEqual(analyzeConnections({mode:'ac',components,wires}).warnings,[]);
  const all=analyzeConnections({mode:'ac',components,wires:[...wires,lead('W4','PS1','a','PS1','b'),lead('W5','PS1','b','PS1','c')]});
  assert.deepEqual(all.warnings.map(x=>x.severity),['check']);
  assert.match(all.warnings[0].text,/A \/ B \/ C share one net/);
});
