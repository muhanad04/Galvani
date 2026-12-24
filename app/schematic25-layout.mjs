import {GALVANI_VERSION} from './version.mjs';
// A circuit sheet is derived solely from terminals, supplied modules,
// and physical patch leads. Never collapse a short, meter, closed switch or another
// reference while building the drawing. Front panel position/rotation are irrelevant.
import { CATALOG } from './catalog.mjs';
import { isDedicatedMotorBench,readMotorBoard,threePhaseControl } from './motor22-board.mjs';
import { MOTOR_RUN_DEFAULT } from './motor22-settings.mjs';

const collator=new Intl.Collator('en',{numeric:true,sensitivity:'variant'});
const cmp=(a,b)=>collator.compare(a,b)||(a<b?-1:a>b?1:0);
const fmt=(n,d=4)=>Number.isFinite(n)?String(Number(n.toPrecision(d))):'—';
function si(n,u){
 if(!Number.isFinite(n))return '—'; if(n===0)return '0 '+u;
 const p=[[1e12,'T'],[1e9,'G'],[1e6,'M'],[1e3,'k'],[1,''],[1e-3,'m'],[1e-6,'µ'],[1e-9,'n'],[1e-12,'p']].find(([s])=>Math.abs(n)>=s);
 return p?fmt(n/p[0])+' '+p[1]+u:fmt(n)+' '+u;
}
export const DRAWING_HEADING='Circuit drawing';
const counted=(n,s)=>n+' '+s+(n===1?'':'s');
const params=c=>({...CATALOG[c.type]?.defaults,...c.params});
const sourceLabel=s=>si(s.lineLineRms,'V')+' L-L RMS · '+s.sequence;
function value(c){
 const p=params(c);switch(c.type){
 case 'dc-source':return si(p.voltage,'V')+' DC';case 'ac-source':return si(p.rms,'V')+' RMS · '+fmt(p.phase)+'°';
 case 'resistor':return si(p.resistance,'Ω');case 'capacitor':return si(p.capacitance,'F');case 'inductor':return si(p.inductance,'H');
 case 'relay-coil':return si(p.resistance,'Ω')+' + '+si(p.inductance,'H');case 'switch':return p.closed?'Closed':'Open';
 case 'voltmeter':return p.loaded?si(p.inputResistance,'Ω')+' input':'Ideal voltmeter';case 'ammeter':return 'Ammeter';
 case 'load-bank':return 'Branches '+([1,2,3].filter(i=>p['s'+i]).join(', ')||'open');
 case 'wattmeter':return 'Wattmeter';case 'scope':return 'Two channels';case 'ground':return 'Reference';
 case 'transformer':return p.ratio>=1?fmt(p.ratio)+' : 1':'1 : '+fmt(1/p.ratio);
 case 'three-phase-source':return 'Three-phase supply';case 'induction-motor':return 'Three-phase motor';
 default:return CATALOG[c.type]?.label||'Module';}
}
const address=(a,b)=>JSON.stringify([a,b]);
function netlist(b){
 const cc=b.components??[],ws=b.wires??[], parent=new Map(),pins=new Map();
 for(const c of cc){for(const p of CATALOG[c.type]?.pins??[]){const k=address(c.id,p.id);parent.set(k,k);pins.set(k,{id:c.id,pin:p.id});}}
 const root=k=>{let r=k;while(parent.get(r)!==r)r=parent.get(r);while(k!==r){const n=parent.get(k);parent.set(k,r);k=n;}return r;};
 for(const w of ws){const a=address(w.from.id,w.from.pin),c=address(w.to.id,w.to.pin);if(parent.has(a)&&parent.has(c))parent.set(root(a),root(c));}
 const groups=new Map();for(const [k,p] of pins){const r=root(k);if(!groups.has(r))groups.set(r,[]);groups.get(r).push(p);}
 const addrCmp=(a,b)=>cmp(a.id,b.id)||cmp(a.pin,b.pin);const gg=[...groups.values()].map(g=>g.sort(addrCmp)).sort((a,b)=>addrCmp(a[0],b[0]));
 const by=new Map();const nets=gg.map((terminals,i)=>{const id='N'+String(i+1).padStart(2,'0');for(const t of terminals)by.set(address(t.id,t.pin),id);return {id,terminals,patched:terminals.length>1};});
 const components=cc.map(c=>({id:c.id,type:c.type,value:value(c),params:params(c),pins:CATALOG[c.type].pins.map(p=>({id:p.id,label:p.label,net:by.get(address(c.id,p.id))}))})).sort((a,b)=>cmp(a.id,b.id));
 return {nets,components};
}
const netAt=(c,p)=>c.pins.find(x=>x.id===p)?.net;
const isSrc=c=>['dc-source','ac-source'].includes(c.type);
const isEdge=c=>['resistor','inductor','capacitor','switch','load-bank','relay-coil','ammeter','wattmeter'].includes(c.type);
// Identify, rather than assume, one real source-to-return path. Extra scope and
// voltmeter leads are retained. Any unsupported graph (including an incomplete
// connection) is drawn as accurately labelled ports, never a guessed wire.
function findRoute(s){
 const cc=s.components, sources=cc.filter(isSrc);if(sources.length!==1)return null;
 const src=sources[0],start=netAt(src,'p'),end=netAt(src,'n');if(start===end)return null;
 const grounds=cc.filter(c=>c.type==='ground');
 if(grounds.length>1||grounds.some(c=>c.pins[0].net!==end))return null;
 if(cc.some(c=>!isEdge(c)&&!isSrc(c)&&!['ground','scope','voltmeter'].includes(c.type)))return null;
 const e=cc.filter(isEdge).map(c=>{const a=c.pins[0],b=c.pins[1];return {c,p:a.id,q:b.id,a:a.net,b:b.net};});if(!e.length||e.length>7)return null;
 const adj=new Map();for(const x of e){if(x.a===x.b)return null;for(const k of [x.a,x.b]){if(!adj.has(k))adj.set(k,[]);adj.get(k).push(x);}}
 if(!adj.has(start)||!adj.has(end))return null;
 const path=[],seen=new Set();let node=start;
 while(node!==end){
  const next=(adj.get(node)||[]).filter(x=>!seen.has(x));
  if(next.length!==1)return null;
  const x=next[0];seen.add(x);const forward=x.a===node;path.push({...x,forward,fromNet:node,toNet:forward?x.b:x.a});node=forward?x.b:x.a;
 }
 if(seen.size!==e.length)return null;
 const pathNets=new Set([start,...path.map(x=>x.toNet)]);
 if(cc.some(c=>c.pins.some(p=>!pathNets.has(p.net))))return null;
 return {src,start,end,path,ground:grounds[0]};
}
const light='#596771', ink='#152e3f', dark='#202b30', wire='#19384b', blue='#245879', lineGray='#cdd4d6';
function draw(s){
 const it=s.items, pl=s.placements;
 const put=(kind,m,role='symbol',meta={})=>it.push({kind,...m,role,...meta});
 const ln=(x1,y1,x2,y2,role='wire',m={})=>put('line',{x1,y1,x2,y2},role,m);
 const poly=(points,role='symbol',closed=false,m={})=>put('poly',{points,closed},role,m);
 const circ=(x,y,r,role='symbol',m={})=>put('circle',{x,y,r},role,m);
 const rect=(x,y,w,h,role='symbol',m={})=>put('rect',{x,y,w,h},role,m);
 const tx=(x,y,text,size=14,anchor='start',role='label',m={})=>put('text',{x,y,text:String(text),size,anchor},role,m);
 function device(c,x1,y1,x2,y2,kind=c.type,pin1=c.pins[0],pin2=c.pins[1]){
  const key=c.id+':'+kind+':'+pl.length, m={part:c.id,symbolKey:key};const len=Math.hypot(x2-x1,y2-y1)||1;
  const dx=(x2-x1)/len,dy=(y2-y1)/len,X=(x1+x2)/2,Y=(y1+y2)/2;
  const pt=(u,v)=>[+(X+u*dx-v*dy).toFixed(3),+(Y+u*dy+v*dx).toFixed(3)];
  const l=(a,b,d,e)=>{const f=pt(a,b),t=pt(d,e);ln(...f,...t,'symbol',m)};
  const g=(points,close=false)=>poly(points.map(([a,b])=>pt(a,b)),'symbol',close,m);
  const round=(u,v,r,role='symbol')=>circ(...pt(u,v),r,role,m);
  const glyph=(u,v,t,size=14)=>{const [x,y]=pt(u,v);tx(x,y+size*.31,t,size,'middle','ink',m);};
  pl.push({key,id:c.id,type:c.type,kind,notation:s.notation,x1,y1,x2,y2,from:[x1,y1],to:[x2,y2],fromPin:pin1.id,toPin:pin2.id,fromNet:pin1.net,toNet:pin2.net,closed:c.params.closed===true});
  const stubs=(n)=>{l(-len/2,0,-n,0);l(n,0,len/2,0);};
  if(kind==='resistor'){
   stubs(19);
   if(s.notation==='ansi')g([[-19,0],[-16,-6],[-10,6],[-4,-6],[2,6],[8,-6],[14,6],[19,0]]);
   else g([[-19,-6],[19,-6],[19,6],[-19,6]],true);
  }else if(kind==='capacitor'){
   stubs(3.3);l(-3.3,-11,-3.3,11);l(3.3,-11,3.3,11);
  }else if(kind==='inductor'){
   stubs(20);const points=[];for(let k=0;k<4;k++){for(let j=0;j<=9;j++){let a=Math.PI-(j/9)*Math.PI;points.push([-15+k*10+5*Math.cos(a),-7*Math.sin(a)]);}}g(points);
  }else if(kind==='switch'){
   stubs(15);round(-15,0,2.2,'open');round(15,0,2.2,'open');l(-13,0,13,c.params.closed?0:-12);
  }else if(['dc-source','ac-source','ammeter','voltmeter','coil-i'].includes(kind)){
   stubs(16);round(0,0,16);
   if(kind==='dc-source'){const [px,py]=pt(-8,0),[nx,ny]=pt(8,0);ln(px-3.1,py,px+3.1,py,'symbol',m);ln(px,py-3.1,px,py+3.1,'symbol',m);ln(nx-3.1,ny,nx+3.1,ny,'symbol',m);}
   else if(kind==='ac-source'){const pts=[];for(let i=0;i<=20;i++){let t=i/20;pts.push([X-10+20*t,Y-4*Math.sin(2*Math.PI*t)]);}poly(pts,'symbol',false,m);}
   else glyph(0,0,kind==='ammeter'?'A':kind==='voltmeter'?'V':'W',17);
   // Sign labels are always associated with catalog pin 1, not implied by page direction. 
   if(kind!=='dc-source'){const uv=Math.abs(dx)>.5?[-20,-8]:[-22,8];const pp=pt(...uv);tx(pp[0],pp[1],'+',12,'middle','ink',m);}
  }else if(kind==='load-bank'||kind==='relay-coil'){
   stubs(23);g([[-23,-13],[23,-13],[23,13],[-23,13]],true);
   if(kind==='relay-coil')g([[-14,8],[14,-8]]);
   else{for(const a of [-10,0,10]){l(a,-7,a,7);l(a-3,-7,a+3,-7);l(a-3,7,a+3,7);}}
  }else{stubs(16);round(0,0,16);glyph(0,0,'?',14);}
 }
 // Two windings and a core, primary on the left. A dot sits at the H1 and X1 ends.
 function transformer(c,x,top,bottom,{gap=17,primaryUp=true,secondaryUp=true}={}){
  const key=c.id+':transformer:'+pl.length,m={part:c.id,symbolKey:key},mid=(top+bottom)/2,r=8.5;
  pl.push({key,id:c.id,type:c.type,kind:'transformer',notation:s.notation,windings:{h1:[x-gap,primaryUp?top:bottom],h2:[x-gap,primaryUp?bottom:top],x1:[x+gap,secondaryUp?top:bottom],x2:[x+gap,secondaryUp?bottom:top]}});
  for(const [side,up] of [[-1,primaryUp],[1,secondaryUp]]){
   const X=x+side*gap,points=[];
   for(let k=0;k<4;k++)for(let j=0;j<=9;j++){const a=-Math.PI/2+j/9*Math.PI;points.push([+(X-side*r*.95*Math.cos(a)).toFixed(3),+(mid-4*r+(2*k+1)*r+r*Math.sin(a)).toFixed(3)]);}
   ln(X,top,X,mid-4*r,'symbol',m);poly(points,'symbol',false,m);ln(X,mid+4*r,X,bottom,'symbol',m);
   circ(X+side*7,up?mid-4*r+4:mid+4*r-4,2.2,'junction',m);
  }
  for(const off of [-2.4,2.4])ln(x+off,mid-4*r,x+off,mid+4*r,'symbol',m);
 }
 function ground(x,y,c){ln(x,y,x,y+10,'wire');ln(x-10,y+10,x+10,y+10,'symbol');ln(x-6,y+14,x+6,y+14,'symbol');ln(x-2,y+18,x+2,y+18,'symbol');tx(x+19,y+17,c.id,11,'start','muted');}
 const ell=(t,n=24)=>t.length>n?t.slice(0,n-1)+'…':t;
 function header(sub){
  const circuitMode=s.motorRun
   ? s.motorReady?'Three-phase AC, '+si(s.motorRun.frequency,'Hz'):'Three-phase wiring only'
   : s.mode==='ac'?'AC, '+si(s.frequency,'Hz'):'DC';
  const resistorNotation=s.components.some(c=>c.type==='resistor')?', '+(s.notation==='ansi'?'US':'IEC')+' resistor symbols':'';
  tx(37,32,DRAWING_HEADING,11,'start','tag');tx(s.width-37,32,circuitMode+resistorNotation,11,'end','muted');
  const title=s.title;const cut=Math.max(28,Math.floor((s.width-80)/15));
  let shown=title.slice(0,cut);if(title.length>cut)shown+='…';
  tx(36,68,shown,27,'start','title');ln(36,84,s.width-36,84,'rule');tx(37,108,sub,12,'start','muted');
 }
 function footer(y){
  ln(36,y,s.width-36,y,'rule');tx(37,y+21,[counted(s.components.length,'module'),counted(s.nets.filter(n=>n.patched).length,'net'),counted(s.wireCount,'patch lead')].join(', '),11,'start','muted');
  tx(s.width-37,y+21,'Galvani '+GALVANI_VERSION,11,'end','tag');s.height=y+36;
 }
 function labelPair(x,y,id,val,anchor='start'){
  tx(x,y,id,17,anchor,'ink');if(val)tx(x,y+20,val,13,anchor,'muted');
 }
 const net=(x,y,id,a='start')=>tx(x,y,id,11,a,'tag');
 return {ln,poly,circ,rect,tx,device,transformer,ground,header,footer,labelPair,net,ell};
}
function loop(s,r){
 const d=draw(s),{ln,circ,tx,device,ground,header,footer,labelPair,net}=d;
 const first=r.path.slice(0,-1),last=r.path.at(-1),span=166,left=106,loadX=left+(first.length+1)*span;
 const vms=s.components.filter(c=>c.type==='voltmeter');
 const across=(c,top,bottom)=>c.pins.length===2&&(c.pins[0].net===top&&c.pins[1].net===bottom||c.pins[1].net===top&&c.pins[0].net===bottom);
 const rightVM=vms.find(c=>across(c,last.fromNet,r.end));const vx=loadX+160;
 // Spare horizontal room separates probe marks / source labels even in the 1-part example.
 s.width=Math.max(706,(rightVM?vx:loadX)+178);header('Matching net labels identify the same connection.');
 const top=181,bot=355,mid=(top+bot)/2;
 function wire(x1,y1,x2,y2,id){ln(x1,y1,x2,y2,'wire',{net:id});}
 function bip(c,p1,p2,x1,y1,x2,y2,flip,kind=c.type){const a=flip?[x2,y2,x1,y1]:[x1,y1,x2,y2];device(c,...a,kind,p1,p2);}
 let curX=left,curNet=r.start;
 device(r.src,left,mid-47,left,mid+47);wire(left,top,left,mid-47,r.start);wire(left,mid+47,left,bot,r.end);
 labelPair(left+28,mid-6,r.src.id,r.src.value);net(left-9,top-9,r.start,'end');
 for(const e of first){const middle=curX+span/2;wire(curX,top,middle-37,top,curNet);bip(e.c,e.c.pins[0],e.c.pins[1],middle-37,top,middle+37,top,!e.forward,e.c.type==='wattmeter'?'coil-i':e.c.type);
  const right=curX+span;wire(middle+37,top,right,top,e.toNet);labelPair(middle,top-44,e.c.id,e.c.type==='wattmeter'?'Current coil':e.c.value,'middle');
  if(e.toNet!==last.fromNet)net(right,top+18,e.toNet,'middle'); curX=right;curNet=e.toNet;}
 wire(curX,top,loadX,top,last.fromNet);net(loadX+9,top-8,last.fromNet);
 const kind=last.c.type==='wattmeter'?'coil-i':last.c.type;
 wire(loadX,top,loadX,mid-43,last.fromNet);bip(last.c,last.c.pins[0],last.c.pins[1],loadX,mid-43,loadX,mid+43,!last.forward,kind);
 wire(loadX,mid+43,loadX,bot,r.end);labelPair(loadX+26,mid-4,last.c.id,last.c.type==='wattmeter'?'Current coil':last.c.value);
 if(rightVM){
  wire(loadX,top,vx,top,last.fromNet);wire(vx,top,vx,mid-43,last.fromNet);
  bip(rightVM,rightVM.pins[0],rightVM.pins[1],vx,mid-43,vx,mid+43,rightVM.pins[0].net!==last.fromNet);
  wire(vx,mid+43,vx,bot,r.end);wire(loadX,bot,vx,bot,r.end);
  circ(loadX,top,3.5,'junction',{net:last.fromNet});circ(loadX,bot,3.5,'junction',{net:r.end});
  labelPair(vx+25,mid-4,rightVM.id,rightVM.value);
 }
 wire(left,bot,loadX,bot,r.end);net(left-9,bot+6,r.end,'end');
 if(r.ground){const gx=(left+loadX)/2;circ(gx,bot,3.5,'junction',{net:r.end});ground(gx,bot,r.ground);}
 const extra=[];
 for(const c of s.components){
  if(c.type==='scope')extra.push([c.id,'Scope',c.pins]);
  if(c.type==='wattmeter')extra.push([c.id,'Wattmeter',c.pins]);
  if(c.type==='voltmeter'&&c!==rightVM)extra.push([c.id,'Voltmeter',c.pins]);
 }
 let y=400;
 if(extra.length){
  ln(36,y,s.width-36,y,'rule');tx(37,y+24,'Instrument connections',11,'start','tag');y+=51;
  for(const [id,name,pins] of extra){
   tx(37,y,id+'   '+name,14,'start','ink');
   for(let i=0;i<pins.length;i++){const p=pins[i];tx(224+i*102,y,p.label+'  '+p.net,13,'start','label');}
   if(name==='Voltmeter')tx(431,y,s.components.find(c=>c.id===id).value,13,'start','label');
   y+=27;
  }
  y+=6;
 }
 const banks=s.components.filter(c=>c.type==='load-bank');
 for(const c of banks){tx(37,y,c.id+'   Parallel branches:  1 = 4.4 kΩ    ·    2 = 2.2 kΩ    ·    3 = 1.1 kΩ',12,'start','muted'); y+=25;}
 footer(y+2);
}
function branchedRoute(s){
 const sources=s.components.filter(isSrc);if(sources.length!==1)return null;
 const src=sources[0],start=src.pins[0].net,end=src.pins[1].net;if(start===end)return null;
 const cc=s.components,g=cc.filter(c=>c.type==='ground');
 if(g.length>1||g.some(c=>c.pins[0].net!==end)||cc.some(c=>!isSrc(c)&&!isEdge(c)&&!['ground','scope','voltmeter'].includes(c.type)))return null;
 const edges=cc.filter(isEdge).map(c=>({c,a:c.pins[0].net,b:c.pins[1].net}));if(!edges.length||edges.length>13)return null;
 const adj=new Map();for(const e of edges){if(e.a===e.b)return null;for(const n of [e.a,e.b]){if(!adj.has(n))adj.set(n,[]);adj.get(n).push(e);}}
 const used=new Set(),visited=new Set([start]);const rem=n=>(adj.get(n)||[]).filter(e=>!used.has(e));
 function take(e,n){used.add(e);return {...e,forward:e.a===n,fromNet:n,toNet:e.a===n?e.b:e.a};}
 let n=start;const trunk=[];
 while(n!==end&&rem(n).length===1){const e=take(rem(n)[0],n);n=e.toNet;if(visited.has(n))return null;trunk.push(e);visited.add(n);}
 const branches=rem(n);if(branches.length<2||branches.length>4||n===end||trunk.length>3)return null;
 const limbs=[];for(const b of branches){
  let t=n,cur=b,z=[];while(t!==end){if(!cur||used.has(cur))return null;const e=take(cur,t);z.push(e);t=e.toNet;
   if(t===end)break;if(visited.has(t)||rem(t).length!==1)return null;visited.add(t);cur=rem(t)[0];}
  if(z.length>4)return null;limbs.push(z);
 }
 if(used.size!==edges.length)return null;
 const nodes=new Set([start,end,n,...trunk.map(e=>e.toNet),...limbs.flat().map(e=>e.toNet)]);
 if(cc.some(c=>c.pins.some(p=>!nodes.has(p.net))))return null;
 return {src,start,end,ground:g[0],split:n,trunk,limbs};
}
function branches(s,r){
 const d=draw(s),{ln,tx,circ,net,device,ground,labelPair}=d;
 const left=90,step=165,lx=left+(r.trunk.length+1)*step,spacing=177;
 const xx=r.limbs.map((z,i)=>lx+i*spacing),top=185,levels=Math.max(...r.limbs.map(z=>z.length)),bottom=top+Math.max(172,levels*86+32),mid=(top+bottom)/2;
 s.width=xx.at(-1)+175;d.header('Parallel branches share the same two end nets.');
 const w=(x,y,X,Y,n)=>ln(x,y,X,Y,'wire',{net:n});
 function part(e,a,b){const p=e.c.pins;const f=e.forward?a:b,t=e.forward?b:a;device(e.c,...f,...t,e.c.type==='wattmeter'?'coil-i':e.c.type,p[0],p[1]);}
 device(r.src,left,mid-38,left,mid+38);w(left,top,left,mid-38,r.start);w(left,mid+38,left,bottom,r.end);labelPair(left+27,mid-5,r.src.id,r.src.value);
 net(left-5,top-9,r.start,'end');net(left-5,bottom+5,r.end,'end');
 let prev=left;
 for(const [i,e] of r.trunk.entries()){const center=left+(i+.5)*step;w(prev,top,center-37,top,e.fromNet);part(e,[center-37,top],[center+37,top]);const end=left+(i+1)*step;w(center+37,top,end,top,e.toNet);prev=end;labelPair(center,top-44,e.c.id,e.c.type==='wattmeter'?'Current coil':e.c.value,'middle');if(e.toNet!==r.split)net(end,top+19,e.toNet,'middle');}
 w(prev,top,xx.at(-1),top,r.split);if(r.split!==r.start)net(xx[0]-8,top-8,r.split,'end');
 w(left,bottom,xx.at(-1),bottom,r.end);
 r.limbs.forEach((path,i)=>{const x=xx[i],gap=(bottom-top)/path.length;let yy=top;
  if(i!==r.limbs.length-1){circ(x,top,3.5,'junction',{net:r.split});circ(x,bottom,3.5,'junction',{net:r.end});}
  for(const [j,e] of path.entries()){const cy=top+(j+.5)*gap;w(x,yy,x,cy-32,e.fromNet);part(e,[x,cy-32],[x,cy+32]);yy=cy+32;
   labelPair(x+25,cy-5,e.c.id,e.c.type==='wattmeter'?'Current coil':e.c.value);if(j<path.length-1)net(x-7,top+(j+1)*gap+3,e.toNet,'end');}
  w(x,yy,x,bottom,r.end);
 });
 if(r.ground){const gx=(left+xx[0])/2;circ(gx,bottom,3.5,'junction',{net:r.end});ground(gx,bottom,r.ground);}
 let y=bottom+48;const meters=s.components.filter(c=>['scope','wattmeter','voltmeter'].includes(c.type));
 if(meters.length){ln(36,y,s.width-36,y,'rule');tx(37,y+24,'Instrument connections',11,'start','tag');y+=48;for(const c of meters){tx(37,y,c.id+'   '+CATALOG[c.type].label,14,'start','ink');c.pins.forEach((p,i)=>tx(210+i*92,y,p.label+'  '+p.net,13,'start','label'));if(c.type==='voltmeter')tx(410,y,c.value,13,'start','label');y+=26;}}
 if(s.components.some(c=>c.type==='load-bank')){tx(37,y,'Load-bank branches:  1 = 4.4 kΩ    ·    2 = 2.2 kΩ    ·    3 = 1.1 kΩ',12,'start','muted');y+=22;}
 d.footer(y);
}

// One supply, one transformer, and a single series path around each winding.
function transformerRoute(s){
 const cc=s.components,units=cc.filter(c=>c.type==='transformer'),sources=cc.filter(isSrc);
 if(units.length!==1||sources.length!==1)return null;
 if(cc.some(c=>!isEdge(c)&&!isSrc(c)&&!['transformer','ground','scope','voltmeter'].includes(c.type)))return null;
 const unit=units[0],src=sources[0],used=new Set();
 const edges=cc.filter(isEdge).map(c=>({c,a:c.pins[0].net,b:c.pins[1].net}));
 if(edges.some(e=>e.a===e.b))return null;
 const chain=(from,to,limit)=>{
  const path=[];let node=from;const seen=new Set([from]);
  while(node!==to){
   const next=edges.filter(e=>!used.has(e)&&(e.a===node||e.b===node));
   if(next.length!==1||path.length>=limit)return null;
   const e=next[0],forward=e.a===node;used.add(e);node=forward?e.b:e.a;
   if(node!==to&&seen.has(node))return null;
   seen.add(node);path.push({...e,forward,fromNet:forward?e.a:e.b,toNet:node});
  }
  return path;
 };
 const [h1,h2,x1,x2]=['h1','h2','x1','x2'].map(p=>netAt(unit,p));
 const start=netAt(src,'p'),end=netAt(src,'n');
 if(h1===h2||x1===x2||start===end||![h1,h2].includes(end))return null;
 const primaryUp=h2===end,top=primaryUp?h1:h2;
 const feed=chain(start,top,3);if(!feed)return null;
 const secondaryNets=new Set([x1,x2]),primaryNets=new Set([start,end,...feed.map(e=>e.toNet)]);
 if([...secondaryNets].some(n=>primaryNets.has(n)))return null;
 // An unloaded secondary has nothing to walk; otherwise its path ends at X2.
 const loaded=edges.some(e=>!used.has(e));
 const load=loaded?chain(x1,x2,4):[];
 if(!load||used.size!==edges.length)return null;
 for(const e of load){secondaryNets.add(e.fromNet);secondaryNets.add(e.toNet);}
 if([...secondaryNets].some(n=>primaryNets.has(n)))return null;
 const grounds=cc.filter(c=>c.type==='ground');
 if(grounds.length>1||grounds.some(c=>c.pins[0].net!==end))return null;
 const all=new Set([...primaryNets,...secondaryNets]);
 if(cc.some(c=>c.pins.some(p=>!all.has(p.net))))return null;
 return {src,unit,start,end,top,feed,load,x1,x2,primaryUp,ground:grounds[0]};
}
function transformerLoops(s,r){
 const d=draw(s),{ln,tx,circ,net,device,transformer,ground,labelPair}=d,step=150;
 const left=106,core=left+Math.max(1,r.feed.length)*step+34,gap=17,series=r.load.slice(0,-1),last=r.load.at(-1);
 const right=core+gap+(series.length+1)*step;
 s.width=Math.max(706,right+170);d.header('Dots mark winding ends of the same polarity. Matching net labels identify the same connection.');
 const top=190,bottom=364,mid=(top+bottom)/2,w=(x,y,X,Y,n)=>ln(x,y,X,Y,'wire',{net:n});
 const kind=c=>c.type==='wattmeter'?'coil-i':c.type,shown=c=>c.type==='wattmeter'?'Current coil':c.value;
 const across=(path,from)=>{let x=from;for(const e of path){const m=x+step/2;w(x,top,m-37,top,e.fromNet);
  const a=e.forward?[m-37,top,m+37,top]:[m+37,top,m-37,top];device(e.c,...a,kind(e.c));
  w(m+37,top,x+step,top,e.toNet);labelPair(m,top-44,e.c.id,shown(e.c),'middle');x+=step;}return x;};
 device(r.src,left,mid-47,left,mid+47);w(left,top,left,mid-47,r.start);w(left,mid+47,left,bottom,r.end);
 labelPair(left+28,mid-6,r.src.id,r.src.value);net(left-9,top-9,r.start,'end');net(left-9,bottom+6,r.end,'end');
 const px=core-gap,sx=core+gap;
 w(across(r.feed,left),top,px,top,r.top);w(left,bottom,px,bottom,r.end);if(r.feed.length)net(px,top-9,r.top,'end');
 transformer(r.unit,core,top,bottom,{gap,primaryUp:r.primaryUp});labelPair(core,bottom+24,r.unit.id,r.unit.value,'middle');
 net(sx,top-9,r.x1);net(sx,bottom+17,r.x2);
 if(last){
  const x=across(series,sx);w(x,top,right,top,last.fromNet);w(right,top,right,mid-43,last.fromNet);
  const a=last.forward?[right,mid-43,right,mid+43]:[right,mid+43,right,mid-43];device(last.c,...a,kind(last.c));
  w(right,mid+43,right,bottom,r.x2);w(sx,bottom,right,bottom,r.x2);labelPair(right+26,mid-4,last.c.id,shown(last.c));
  if(series.length)net(right+9,top-8,last.fromNet);
 }else for(const [y,n] of [[top,r.x1],[bottom,r.x2]]){w(sx,y,sx+58,y,n);circ(sx+58,y,3,'open',{net:n});}
 if(r.ground){const gx=(left+px)/2;circ(gx,bottom,3.5,'junction',{net:r.end});ground(gx,bottom,r.ground);}
 let y=bottom+76;const meters=s.components.filter(c=>['scope','wattmeter','voltmeter'].includes(c.type));
 if(meters.length){ln(36,y,s.width-36,y,'rule');tx(37,y+24,'Instrument connections',11,'start','tag');y+=48;
  for(const c of meters){tx(37,y,c.id+'   '+CATALOG[c.type].label,14,'start','ink');c.pins.forEach((p,i)=>tx(210+i*92,y,p.label+'  '+p.net,13,'start','label'));y+=26;}}
 d.footer(y);
}

function ports(s){
 // Each module is a local subfigure. A conductor label is repeated only for an
 // actual common patch net; no shared geometric rail can create a false short.
 s.width=916;const d=draw(s),{header,footer,ln,circ,tx,rect,device,transformer,ground}=d;
 const by=new Map(s.nets.map(n=>[n.id,n]));header('Terminals with matching net labels are connected. Hollow circles mark unpatched terminals.');
 const h=139, start=s.motorRun?181:s.threePhaseSources.length?158:130;
 s.printRows={top:start,increment:h,count:Math.ceil(s.components.length/2)};
 if(s.motorRun){
  const m=s.motorRun;
  const load=m.mode==='slip'?fmt(m.slipPercent)+'% rotor slip':fmt(m.loadNm)+' N·m brake torque';
  const config=si(m.lineV,'V')+' RMS line-to-line · '+si(m.frequency,'Hz')+' · '+m.poles+' poles · '+(m.connection==='wye'?'Wye (Y)':'Delta (Δ)')+' · '+load;
  tx(37,139,s.motorReady?'Motor settings: '+config:'Motor model inactive. Settings: '+config,13,'start','label');
 }
 if(s.threePhaseSources.length){
  const availability=s.mode==='ac'?'':' Inactive in DC mode.';
  tx(37,s.motorRun?160:135,'Three-phase terminals: A, B and C; no neutral terminal.'+availability,12,'start','muted');
 }
 const order=s.components.slice().sort((a,b)=>{const rank=c=>isSrc(c)||c.type==='three-phase-source'?0:c.type==='ground'?3:['voltmeter','ammeter','scope','wattmeter'].includes(c.type)?2:1;return rank(a)-rank(b)||cmp(a.id,b.id);});
 function pin(x,y,p,sgn){
  const n=by.get(p.net);circ(x,y,2.8,n.patched?'junction':'open',{net:p.net});
  tx(x+sgn*8,y+4,n.patched?p.net:'open',11,sgn>0?'start':'end',n.patched?'tag':'muted');
 }
 for(let i=0;i<order.length;i++){
  const c=order[i],x=36+(i%2)*449,y=start+Math.floor(i/2)*h,cx=x+208,base=y+73;
  ln(x,y,x+392,y,'rule');tx(x,y+23,c.id,Math.min(17,Math.floor(181/(.72*Math.max(1,c.id.length)))),'start','ink');tx(x+392,y+22,c.value,Math.min(13,Math.floor(179/(.66*Math.max(1,c.value.length)))),'end','muted');
  if(c.type==='ground'){
   const p=c.pins[0];ln(cx-49,base-7,cx,base-7,'wire',{net:p.net});ground(cx,base-7,{id:''});pin(cx-49,base-7,p,-1);tx(cx,base+30,'Reference terminal',12,'middle','muted');
  }else if(c.pins.length===2){
   device(c,cx-54,base,cx+54,base);
   for(const [k,sgn] of [[0,-1],[1,1]]){const xx=cx+sgn*69,p=c.pins[k];ln(cx+sgn*54,base,xx,base,'wire',{net:p.net});pin(xx,base,p,sgn);tx(cx+sgn*44,base+19,p.label,10,'middle','muted');}
   tx(cx,base+40,CATALOG[c.type].label,12,'middle','muted');
  }else if(c.type==='transformer'){
   transformer(c,cx,base-32,base+36);
   for(const [k,sgn,yy] of [[0,-1,base-32],[1,-1,base+36],[2,1,base-32],[3,1,base+36]]){
    const p=c.pins[k];ln(cx+sgn*17,yy,cx+sgn*87,yy,'wire',{net:p.net});pin(cx+sgn*87,yy,p,sgn);tx(cx+sgn*66,yy-4,p.label,10,'middle','muted');}
  }else{
   const name=c.type==='wattmeter'?'W':c.type==='scope'?'SCOPE':c.type==='three-phase-source'?'3~':'M  3~';const half=Math.ceil(c.pins.length/2);
   rect(cx-51,base-19,102,42,'symbol');tx(cx,base+6,name,15,'middle','ink');
   for(let j=0;j<c.pins.length;j++){
    const sign=j<half?-1:1,idx=j<half?j:j-half,nside=j<half?half:c.pins.length-half;
    const yy=base+2+(idx-(nside-1)/2)*21,xx=cx+sign*87,p=c.pins[j];
    ln(cx+sign*51,yy,xx,yy,'wire',{net:p.net});pin(xx,yy,p,sign);
    tx(cx+sign*66,yy-4,p.label,10,'middle','muted');
   }
   tx(cx,base+40,CATALOG[c.type].label,12,'middle','muted');
  }
 }
 let y=start+Math.ceil(order.length/2)*h;
 if(order.filter(c=>c.type==='ground').length>1){tx(37,y,'Ground modules share the model’s 0 V reference. Separate net labels show separate patch wiring.',12,'start','muted');y+=25;}
 const banks=order.filter(c=>c.type==='load-bank');if(banks.length){tx(37,y+1,'Load-bank branches:  1 = 4.4 kΩ    ·    2 = 2.2 kΩ    ·    3 = 1.1 kΩ',12,'start','muted');y+=25;}
 footer(y+2);
}
function addUnpatched(s,spares){
 const {ln,tx,footer}=draw(s),y=s.height-36;
 // Keep the routed main drawing and move only its footer down.
 s.items.splice(-3,3);
 ln(36,y,s.width-36,y,'rule');tx(37,y+25,'Unpatched equipment',11,'start','tag');
 const col=(s.width-74)/2;
 for(const [i,c] of spares.entries()){
  const x=37+(i%2)*col, top=y+48+Math.floor(i/2)*62;
  tx(x,top,c.id+'   '+CATALOG[c.type].label,13,'start','ink');
  tx(x,top+18,c.value,12,'start','muted');
  tx(x,top+34,c.pins.map(p=>p.label+' open').join('   ·   '),11,'start','muted');
 }
 footer(y+42+Math.ceil(spares.length/2)*62);
}
export function layoutSchematic(board,options={}){
 const {nets,components}=netlist(board);
 const s={title:String(board.name||'Untitled bench'),mode:board.mode,frequency:board.frequency||0,notation:options.notation==='ansi'?'ansi':'iec',nets,components,wireCount:(board.wires??[]).length,items:[],placements:[],width:760,height:360,layout:'empty',threePhaseSources:[]};
 if(components.length===2&&isDedicatedMotorBench(board)){
  s.motorRun=board.motorRun??MOTOR_RUN_DEFAULT;
  s.motorReady=readMotorBoard(board,{allowOff:true}).ready;
 }
 for(const c of components.filter(c=>c.type==='three-phase-source')){
  const {dedicated,voltage,frequency,reverseSequence}=threePhaseControl(board,c);
  const source={
   id:c.id,
   lineLineRms:voltage,
   sequence:reverseSequence?'ACB':'ABC',
   frequencyHz:dedicated||s.mode==='ac'?frequency:null,
   basis:dedicated?'motorRun':'patchboard',
   mode:dedicated&&!s.motorReady?'patching-only':s.mode==='ac'?'ac':'inactive',
   terminals:c.pins.map(p=>p.id),
  };
  s.threePhaseSources.push(source);
  c.value=sourceLabel(source);
 }
 if(!components.length){const d=draw(s);d.header('');d.tx(37,181,'No equipment on the bench',22,'start','ink');d.tx(37,210,'Add equipment or load a bench to make a drawing.',15,'start','muted');d.footer(295);return s;}
 const open=new Set(nets.filter(n=>!n.patched).map(n=>n.id));
 const spares=components.filter(c=>c.pins.every(p=>open.has(p.net)));
 // Bounded paper inset; a dense board still goes through the paginated net index.
 const core=spares.length>0&&spares.length<=4?components.filter(c=>!spares.includes(c)):components;
 const local=core===components?s:{...s,components:core};
 const longIds=core.some(c=>c.id.length>10);
 const route=!longIds&&findRoute(local),branch=!route&&!longIds&&branchedRoute(local);
 const coupled=!route&&!branch&&!longIds&&transformerRoute(local);
 if(route||branch||coupled){
  s.components=core;s.layout='circuit';
  if(route)loop(s,route);else if(branch)branches(s,branch);else transformerLoops(s,coupled);
  s.components=components;
  if(core!==components)addUnpatched(s,spares);
 }else{s.layout='net-labels';ports(s);}
 return s;
}
export const makeDrawing=layoutSchematic;
function esc(t){return String(t).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));}
const col={wire,symbol:dark,junction:wire,open:dark,rule:lineGray,ink,tag:blue,muted:light,label:ink,title:ink,paper:'white'};
export function renderSVG(s){
 const md=esc(JSON.stringify({generator:'Galvani '+GALVANI_VERSION,convention:'Physical lead closures only; open terminals are unique.',layout:s.layout,notation:s.notation,components:s.components,nets:s.nets,...(s.threePhaseSources?.length?{threePhaseSources:s.threePhaseSources}:{}),...(s.motorRun?{motorRun:s.motorRun,motorReady:s.motorReady}:{})}));
 const summary=(s.layout==='net-labels'?'Terminal diagram':'Circuit schematic')+' based on '+counted(s.components.length,'module')+' and '+counted(s.wireCount,'patch lead')+'.';
 const a=['<svg xmlns="http://www.w3.org/2000/svg" width="'+s.width+'" height="'+s.height+'" viewBox="0 0 '+s.width+' '+s.height+'" role="img" aria-labelledby="sch-title sch-desc">','<title id="sch-title">'+esc(s.title)+'</title>','<desc id="sch-desc">'+esc(summary)+'</desc>','<metadata>'+md+'</metadata>','<rect width="100%" height="100%" fill="white"/>'];
 for(const m of s.items){const c=col[m.role]||dark,part=m.part?' data-part="'+esc(m.part)+'"':'',net=m.net?' data-net="'+esc(m.net)+'"':'',ex=part+net,stroke=m.role==='rule'?1:1.85;
  if(m.kind==='text'){const weight=['title','tag','ink'].includes(m.role)?600:400;const ff=m.role==='tag'?'ui-monospace, Consolas, monospace':'Arial, Helvetica, sans-serif';a.push('<text x="'+m.x+'" y="'+m.y+'" text-anchor="'+m.anchor+'" fill="'+c+'" font-family="'+ff+'" font-size="'+m.size+'" font-weight="'+weight+'"'+ex+'>'+esc(m.text)+'</text>');continue;}
  const common=' stroke="'+c+'" stroke-width="'+stroke+'" stroke-linecap="round" stroke-linejoin="round"'+ex;
  if(m.kind==='line')a.push('<line x1="'+m.x1+'" y1="'+m.y1+'" x2="'+m.x2+'" y2="'+m.y2+'"'+common+'/>');
  else if(m.kind==='rect')a.push('<rect x="'+m.x+'" y="'+m.y+'" width="'+m.w+'" height="'+m.h+'" fill="white"'+common+'/>');
  else if(m.kind==='poly'){const tag=m.closed?'polygon':'polyline';a.push('<'+tag+' points="'+m.points.map(p=>p.join(',')).join(' ')+'" fill="'+(m.closed?'white':'none')+'"'+common+'/>');}
  else if(m.kind==='circle')a.push('<circle cx="'+m.x+'" cy="'+m.y+'" r="'+m.r+'" fill="'+(m.role==='junction'?c:'white')+'"'+common+'/>');
 }
 a.push('</svg>');return a.join('\n');
}
