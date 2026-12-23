import test from 'node:test';
import assert from 'node:assert/strict';
import {FIXTURES} from '../app/fixtures.mjs';
import {layoutSchematic} from '../app/schematic25-layout.mjs';
import {circuitTikz,escapeCircuitText} from '../app/circuitikz25.mjs';
const bench=(k)=>FIXTURES.find(x=>x.id===k).make();
const draw=(b,options)=>circuitTikz(layoutSchematic(b,options));
test('divider emits exactly two native resistors, sharing the right nodes and direction; voltmeter is not put in series',()=>{
  const b=bench('divider'),s=layoutSchematic(b),t=circuitTikz(s);
  assert.equal((t.match(/ to\[R,/g)||[]).length,2);
  const mid=s.nets.find(n=>n.terminals.some(p=>p.id==='VM1'&&p.pin==='p'));
  assert.deepEqual(mid.terminals,[{id:'R1',pin:'b'},{id:'R2',pin:'a'},{id:'VM1',pin:'p'}]);
  assert.ok(t.includes('% net '+mid.id+' = R1:b, R2:a, VM1:p'));
  assert.ok(t.includes('% R2  a ('+mid.id+')'));
  assert.match(t,/\\documentclass\[border=2.5mm\]\{standalone\}/);
  assert.match(t,/\\usepackage\{circuitikz\}/);
  assert.match(t,/\\end\{document\}\n$/);
});
test('same bench in two resistor conventions has same connectivity and editable native pipes',()=>{
  const b=bench('rc'),a=draw(b,{notation:'ansi'}),i=draw(b,{notation:'iec'});
  assert.ok(a.includes('american resistors'));assert.ok(i.includes('european resistors'));
  assert.deepEqual(a.split('\n').filter(x=>x.startsWith('% net ')),i.split('\n').filter(x=>x.startsWith('% net ')));
  assert.match(i,/ to\[C,/);assert.match(i,/\\ensuremath\{\\mu\}/);
});
test('named switch is exported in its actual state; all native path coordinates are numeric-only',()=>{
  const b=bench('commission');const sw=b.components.find(c=>c.type==='switch');
  sw.params.closed=false;const a=draw(b);assert.match(a,/ to\[cute open switch,/);
  sw.params.closed=true;const c=draw(b);assert.match(c,/ to\[cute closed switch,/);
  assert.ok(c.split('\n').filter(x=>x.startsWith('\\coordinate')).every(x=>/^\\coordinate \(gvc[0-9]+[ab]\) at \([-\d.]+,[-\d.]+\);$/.test(x)));
});
test('nonlinear positioning and bench device rotations do not change an exported circuit',()=>{
  const b=bench('rc'),a=draw(b); b.components.reverse().forEach((m,i)=>{m.rotation=90*i;m.x+=137*i;m.y-=17*i;});b.wires.reverse();
  assert.equal(a,draw(b));
});
test('every real fixture and disconnected terminal sheet are renderable; reference grounds stay separated',()=>{
  for(const ex of FIXTURES){const b=ex.make(),s=layoutSchematic(b),t=circuitTikz(s);assert.equal((t.match(/^% net /gm)||[]).length,s.nets.length,ex.id);assert.ok(!t.includes('NaN'));}
  const b=bench('divider');b.wires=[];const s=layoutSchematic(b),t=circuitTikz(s);
  assert.ok(s.nets.every(n=>n.terminals.length===1));assert.equal((t.match(/^% net /gm)||[]).length,s.components.reduce((n,c)=>n+c.pins.length,0));
});
test('text encoding never emits user commands, active accents, TeX comments, control lines or a raw double caret',()=>{
  const n='Gain % # \\write18{ignored} & _ $ ~ ^^^^000D \n ! \u2029 \u202e x';
  const s=escapeCircuitText(n);assert.ok(!s.includes('\\write'));assert.ok(s.includes('\\%'));assert.ok(!s.includes('^^'));assert.ok(!s.includes('\n'));assert.ok(!s.includes('\u2029'));assert.ok(!s.includes('\u202e'));assert.match(s,/\\&/);
  const u=escapeCircuitText('25 μF, 1 kΩ, −45°; ماء');assert.match(u,/\\mu/);assert.match(u,/\\Omega/);assert.match(u,/\\circ/);assert.match(u,/\\GalvGlyph\{0645\}/);assert.ok([...u].every(c=>c.codePointAt(0)<128));
});
test('arbitrary ids in net comments have no executable line breaks or user-named TeX coordinates',()=>{
  const s=layoutSchematic(bench('divider'));s.nets[0].terminals[0].id='test^^M\n\\input{what}';
  const t=circuitTikz(s);assert.ok(!t.includes('^^M'));assert.ok(!t.includes('\\input{what}'));assert.ok(t.includes('[U+5C]'));
});
test('long forms keep explicit independent per-port connections and finite coordinates',()=>{
  const s=layoutSchematic(bench('parallel')),t=circuitTikz(s);assert.equal((t.match(/^% net /gm)||[]).length,s.nets.length);assert.ok(t.includes('GND1:g'));assert.ok(!/\bNaN\b/.test(t));
  s.items.unshift({kind:'line',x1:NaN,x2:0,y1:0,y2:0});assert.throws(()=>circuitTikz(s),/coordinate/);
});
test('wide series RLC capacitors use a smaller native body than a resistor, preserving value label clearance',()=>{
  const t=draw(bench('rlc'));const len=k=>Number(t.match(new RegExp('to\\['+k+',bipoles/length=([0-9.]+)bp'))[1]);assert.ok(len('C')<len('R')*.80);
});
