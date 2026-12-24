import test from 'node:test';
import assert from 'node:assert/strict';
import { CATALOG } from '../app/catalog.mjs';
import { FIXTURES } from '../app/fixtures.mjs';
import { STEP_BOARDS } from '../app/step23-fixtures.mjs';
import { layoutSchematic, renderSVG } from '../app/schematic25-layout.mjs';
const bench=id=>FIXTURES.find(x=>x.id===id).make();
const trim=s=>s.map(g=>g.map(t=>t.id+'.'+t.pin).sort().join('|')).sort();
function reachable(b){
 const graph=new Map();for(const c of b.components)for(const p of CATALOG[c.type].pins)graph.set(c.id+'.'+p.id,new Set());
 for(const w of b.wires){let a=w.from.id+'.'+w.from.pin,d=w.to.id+'.'+w.to.pin;graph.get(a).add(d);graph.get(d).add(a);}
 const seen=new Set(),out=[];
 for(const v of graph.keys())if(!seen.has(v)){const stack=[v],g=[];seen.add(v);while(stack.length){const s=stack.pop();g.push(s);for(const nb of graph.get(s))if(!seen.has(nb)){seen.add(nb);stack.push(nb);}}out.push(g.sort().join('|'));}return out.sort();
}
const bare=(type,id)=>({id,type,x:0,y:0,rotation:0,params:{}});
const wire=(i,id,p,id2,p2)=>({id:'W'+i,from:{id,pin:p},to:{id:id2,pin:p2}});
test('rebuild physical patch equivalence by independent search on every exercise, irrespective of direction',()=>{
 for(const f of [...FIXTURES,...STEP_BOARDS]){let b=f.make(),s=layoutSchematic(b);assert.deepEqual(trim(s.nets.map(n=>n.terminals)),reachable(b),f.id);assert.equal(s.components.length,b.components.length);}
});
test('stock exercises route supported two-terminal sources and honestly label unsupported three-phase layouts',()=>{
 for(const f of [...FIXTURES.filter(x=>x.id!=='empty'),...STEP_BOARDS]){
  const b=f.make();b.name='completely different';const s=layoutSchematic(b);
  const threePhase=b.components.some(c=>c.type==='three-phase-source');
  // The polarity test joins the windings, so it has no separate primary and secondary loops.
  assert.equal(s.layout,threePhase||f.id==='xfmr-polarity'?'net-labels':'circuit',f.id);
  if(threePhase)assert.ok(s.items.some(i=>i.kind==='text'&&i.text.includes('no neutral terminal')),f.id);
 }
});
test('rack position, rotation, power, module and lead order do not change topology or native pinned geometry',()=>{
 const b=bench('divider'),d=layoutSchematic(b);b.power=true;b.components.reverse();for(const p of b.components){p.x+=54;p.y+=93;p.rotation=270;}b.wires.reverse();for(const w of b.wires)[w.from,w.to]=[w.to,w.from];assert.deepEqual(layoutSchematic(b),d);
});
test('a repatched divider becomes a new circuit rather than a fixed exercise illustration',()=>{
 const b=bench('divider'),s=layoutSchematic(b);const n0=s.components.find(x=>x.id==='VM1').pins[0].net;
 b.wires.find(w=>w.to.id==='VM1'&&w.to.pin==='p').from={id:'V1',pin:'p'};const t=layoutSchematic(b);
 const pin=(id,p)=>t.components.find(c=>c.id===id).pins.find(q=>q.id===p).net;
 assert.equal(pin('VM1','p'),pin('V1','p'));assert.notDeepEqual(s.nets,t.nets);assert.notEqual(s.items.filter(i=>i.part==='VM1').length,t.items.filter(i=>i.part==='VM1').length);
 assert.ok(n0);
});
test('closed switch and current meter retain separate external patch nets; voltage pair on wattmeter stays distinct',()=>{
 const s=layoutSchematic(bench('commission')),c=i=>s.components.find(x=>x.id===i);
 assert.notEqual(c('S1').pins[0].net,c('S1').pins[1].net);assert.notEqual(c('AM1').pins[0].net,c('AM1').pins[1].net);
 assert.equal(c('WM1').pins.length,4);assert.notEqual(c('WM1').pins[0].net,c('WM1').pins[1].net);
 assert.equal(c('WM1').pins[2].net,c('RL1').pins[0].net);assert.ok(s.items.some(i=>i.kind==='text'&&i.text==='Instrument connections'));
});
test('polarity follows the real mounted jack even if a voltmeter has been plugged in backwards',()=>{
 const b=bench('divider');for(const w of b.wires)for(const p of [w.from,w.to])if(p.id==='VM1')p.pin=p.pin==='p'?'n':'p';
 const s=layoutSchematic(b),vm=s.placements.find(p=>p.id==='VM1');assert.ok(vm.from[1]>vm.to[1]);assert.equal(vm.fromPin,'p');
});
test('two physically disconnected reference jacks are shown separately; no unpatched scope channel is silently grounded',()=>{
 const b={name:'Two grounds',mode:'dc',components:[bare('ground','G1'),bare('ground','G2'),bare('scope','OSC1')],wires:[]};const s=layoutSchematic(b);
 assert.equal(s.layout,'net-labels');assert.equal(s.nets.length,6);assert.ok(s.nets.every(n=>!n.patched));assert.equal(s.items.filter(i=>i.role==='open').length,6);assert.ok(s.items.some(i=>i.text?.includes('0 V reference')&&i.text.includes('separate patch wiring')));
});
test('all catalog types are represented in disconnected and three-phase diagrams without implying nonexistent conductors',()=>{
 const b={name:'Cabinet',mode:'dc',components:Object.keys(CATALOG).map((type,i)=>bare(type,'X'+i)),wires:[]};const s=layoutSchematic(b);
 assert.equal(s.layout,'net-labels');assert.equal(s.nets.length,Object.values(CATALOG).reduce((a,c)=>a+c.pins.length,0));assert.equal(s.items.filter(i=>i.role==='open').length>=s.nets.length,true);
 const n={name:'Motor',components:[bare('three-phase-source','PS1'),bare('induction-motor','M1')],wires:['a','b','c'].map((p,i)=>wire(i,'PS1',p,'M1',p)),mode:'ac',frequency:50};
 const m=layoutSchematic(n);assert.deepEqual(trim(m.nets.map(v=>v.terminals)),['M1.a|PS1.a','M1.b|PS1.b','M1.c|PS1.c']);assert.equal(m.layout,'net-labels');
});
test('shorted sources are shown as actually patched, never prettified back into a functioning series circuit',()=>{
 const b=bench('divider');b.wires.push(wire(70,'V1','p','V1','n'));const s=layoutSchematic(b);assert.equal(s.layout,'net-labels');const p=s.components.find(c=>c.id==='V1').pins;assert.equal(p[0].net,p[1].net);
});
test('ANSI vs IEC changes only resistor geometry, not wires, values or component direction',()=>{
 const b=bench('rc'),a=layoutSchematic(b,{notation:'ansi'}),e=layoutSchematic(b);assert.deepEqual(a.nets,e.nets);assert.deepEqual(a.components,e.components);
 const pr=(s)=>s.items.find(i=>i.kind==='poly'&&i.part==='R1');assert.ok(pr(a).points.length>pr(e).points.length);assert.ok(pr(e).closed);assert.ok(!pr(a).closed);
});
test('all physical DC-source glyphs have upright plus and horizontal minus, including fallback pages',()=>{
 for(const b of [bench('divider'),{name:'Supply',components:[bare('dc-source','V1')],wires:[],mode:'dc'}]){const s=layoutSchematic(b),lines=s.items.filter(i=>i.kind==='line'&&i.part==='V1');const minus=lines.at(-1);assert.equal(minus.y1,minus.y2);assert.ok(minus.x1<minus.x2);}
});
test('maximal 64-module sheet is paginable; rectangle caption and terminal bounds stay in page',()=>{
 const b={name:'Many components',mode:'dc',wires:[],components:Array.from({length:64},(_,i)=>bare('resistor','R'+i))};const s=layoutSchematic(b);assert.deepEqual(s.printRows,{top:130,increment:139,count:32});assert.ok(s.height>4430);for(const i of s.items)if(i.kind==='text'){assert.ok(i.y>0&&i.y<s.height,i.text);assert.ok(i.x>0&&i.x<s.width,i.text);}
});
test('escaped title safely survives SVG as text and in valid JSON metadata; no external content',()=>{
 const b=bench('divider');b.name='report </title><script>alert(1)</script> & " Ω';const x=renderSVG(layoutSchematic(b));
 assert.doesNotMatch(x,/<script|<foreignObject|<image\b|\sonload=|\shref=/);assert.match(x,/&lt;script&gt;/);assert.match(x,/<metadata>/);assert.ok(x.endsWith('</svg>'));
});
test('all returned graphical coordinates are finite and bounded, including an empty drawing',()=>{
 for(const f of [...FIXTURES,...STEP_BOARDS]){const s=layoutSchematic(f.make());for(const i of s.items){const pts=i.points??(i.x!==undefined?[[i.x,i.y]]:[[i.x1,i.y1],[i.x2,i.y2]]);for(const [x,y] of pts){assert.ok(Number.isFinite(x)&&Number.isFinite(y));assert.ok(x>=0&&x<=s.width&&y>=0&&y<=s.height);}}}
 assert.equal(layoutSchematic(bench('empty')).layout,'empty');
});
