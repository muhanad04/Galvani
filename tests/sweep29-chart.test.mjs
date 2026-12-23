import assert from 'node:assert/strict';
import test from 'node:test';
import {sweepSVG29,sweepSampleAtSVGX29} from '../app/sweep29-chart.mjs';

const ok=(value)=>({value,status:'ok',reason:null});
const gap=()=>({value:null,status:'open',reason:'Not patched'});
const make=(xs,values,spacing='linear',traces=[{key:'m',label:'VM1 Voltage',unit:'V'}])=>({
 parameter:{key:'resistance',label:'Resistance',unit:'Ω'},config:{spacing,start:xs[0],stop:xs.at(-1),count:xs.length},traces,
 points:xs.map((x,i)=>({x,readings:values[i]})),board:{name:'Test'},createdAt:1,
});
function path(svg,i=0){
 const block=svg.split('data-trace="'+i+'">')[1].split('</g>')[0];
 return block.match(/<path fill="none"[^>]* d="([^"]+)"/)?.[1]??'';
}
const locations=d=>[...d.matchAll(/([ML]) ([^ ]+) ([^ ]+)/g)].map(a=>[a[1],+a[2],+a[3]]);

test('decades occupy equal horizontal distances and pointer lookup uses the rendered screen metric',()=>{
 const r=make([1,10,100,1000],[[ok(1)],[ok(4)],[ok(8)],[ok(12)]],'log');
 const s=sweepSVG29(r),a=locations(path(s));
 assert.equal(a.length,4);
 assert.equal(a[0][1],91);assert.equal(a[3][1],868);
 assert.equal(a[1][1]-a[0][1],a[2][1]-a[1][1]);
 assert.equal(sweepSampleAtSVGX29(r,300),1);
 assert.equal(sweepSampleAtSVGX29(r,650),2);
 assert.equal(sweepSampleAtSVGX29(r,-10),0);assert.equal(sweepSampleAtSVGX29(r,999),3);
 assert.match(s,/Logarithmic horizontal scale/);assert.match(s,/Resistance \(Ω\), log scale/);
 const lin=locations(path(sweepSVG29({...r,config:{spacing:'linear'}})));
 assert.ok(lin[1][1]-lin[0][1]<30);
});

test('signed, zero and isolated actual readings are marked without ever bridging a gap',()=>{
 const r=make([1,2,3,4,5],[[ok(-3)],[gap()],[ok(0)],[ok(3)],[{value:4,status:'overrange'}]]);
 const s=sweepSVG29(r),a=locations(path(s));
 assert.deepEqual(a.map(i=>i[0]),['M','M','L']);
 assert.ok(a[0][2]>a[1][2]&&a[1][2]>a[2][2]);
 assert.equal((s.match(/ data-sample="/g)||[]).length,3);
 assert.match(s,/data-sample="0"/);assert.match(s,/data-sample="2"/);assert.doesNotMatch(s,/data-sample="1"|data-sample="4"/);
 assert.match(s,/2 readings unavailable/);assert.match(s,/>−[\d.]+<\/text>/);assert.match(s,/>0<\/text>/);
});

test('independent physical units get their own axis; matching units share an axis; missing traces are labelled',()=>{
 const t=[{label:'VM1',unit:'V'},{label:'AM1',unit:'A'},{label:'VM2',unit:'V'},{label:'WM1',unit:'W'}];
 const s=sweepSVG29(make([1,2],[[ok(100),ok(.8),ok(75),gap()],[ok(120),ok(.7),ok(90),gap()]],'linear',t));
 assert.match(s,/>V<\/text>/);
 for(const u of ['A','W'])assert.ok(s.includes('>'+u+'</text>'),u);
 assert.equal((s.match(/>No valid readings</g)||[]).length,1);
 assert.equal((s.match(/data-trace=/g)||[]).length,3);
 assert.ok(s.indexOf('data-trace="2"')<s.indexOf('data-trace="1"'));
});

test('principal phase ends break at wrap, and lab tick labels use round physical units',()=>{
 const phase=make([1,2,3],[[ok(179)],[ok(-179)],[ok(-176)]],'linear',[{label:'Phase',unit:'°'}]);
 assert.deepEqual(locations(path(sweepSVG29(phase))).map(([command])=>command),['M','M','L']);
 const power=make([12,18,24],[[ok(21)],[ok(47.25)],[ok(84)]],'linear',[{label:'Power',unit:'W'}]);
 const s=sweepSVG29(power);
 for(const v of [14,20,40,60,80,100])assert.match(s,new RegExp('>'+v+'</text>'));
});

test('timestamp-independent SVG has no cursor by default; cursor marks only the requested sample',()=>{
 const r=make([1,2,3],[[ok(3)],[gap()],[ok(4)]]);
 const plain=sweepSVG29(r);
 assert.equal(sweepSVG29({...r,createdAt:123}),plain);
 assert.equal(sweepSVG29(r,{cursor:null}),plain);
 assert.equal(sweepSVG29(r,{cursor:7}),plain);
 const selected=sweepSVG29(r,{cursor:1});
 assert.match(selected,/data-cursor="1"/);
 assert.match(selected,/Sample 2 of 3/);
 assert.doesNotMatch(plain,/data-cursor|Sample 2 of 3/);
 assert.equal(path(selected),path(plain));
 assert.doesNotMatch(selected,/data-sample="1"/);
});

test('embedded sweep removes duplicate display text, but preserves plot graphics and accessible data',()=>{
 const r=make([1,10,100],[[ok(0)],[gap()],[ok(-4)]],'log');
 const standalone=sweepSVG29(r,{cursor:1});
 const embedded=sweepSVG29(r,{cursor:1,embedded:true});
 const height=s=>Number(s.match(/viewBox="0 0 900 (\d+)"/)?.[1]);
 assert.ok(height(standalone)-height(embedded)>100);
 assert.match(standalone,/>Parameter sweep<\/text>|Markers show simulated values/);
 assert.doesNotMatch(embedded,/>Parameter sweep<\/text>|Markers show simulated values|Sample 2 of 3/);
 assert.match(embedded,/<title>Parameter sweep: Resistance \(Ω\)<\/title>/);
 assert.match(embedded,/<desc>Logarithmic horizontal scale\. Traces: VM1 Voltage \(V\)\. 1 reading unavailable\.<\/desc>/);
 assert.match(embedded,/Resistance \(Ω\), log scale/);
 assert.match(embedded,/data-cursor="1"/);
 const sig=svg=>locations(path(svg)).map(([cmd,x])=>[cmd,x]);
 assert.deepEqual(sig(embedded),sig(standalone));
 assert.match(embedded,/data-sample="0"/);
 assert.doesNotMatch(embedded,/data-sample="1"/);
});

test('labels are valid escaped SVG text and finite markup holds with empty and very narrow axes',()=>{
 const r=make([1,1+Number.EPSILON],[[ok(1)],[ok(1+Number.EPSILON)]]);
 r.parameter.label='I & V <report> "Q" \u0000';
 r.traces[0].label="Two 'probes' & notes";
 const s=sweepSVG29(r);
 assert.match(s,/I &amp; V &lt;report&gt; &quot;Q&quot;/);
 assert.match(s,/Two &apos;probes&apos; &amp; notes/);
 assert.doesNotMatch(s,/NaN|Infinity|\u0000/);
 assert.ok(s.startsWith('<svg xmlns="http://www.w3.org/2000/svg"'));
 assert.ok(s.endsWith('</svg>'));
 assert.match(sweepSVG29({...r,points:[]}),/No results to plot/);
 assert.equal(sweepSampleAtSVGX29({...r,points:[]},450),null);
});
