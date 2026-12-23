/* Self-contained, deterministic drawing of discrete sweep samples. Shared by
   the workbench preview and the exported SVG; not a curve fit or simulation. */
const W=900,L=91,R=868,SPAN=R-L;
const COLORS=['#12619a','#ad4326','#00776b','#704592','#6b5a18','#4e546a'];
const DASH=['','7 5','2 4','11 4 2 4','5 3','10 5'];
const FONT='IBM Plex Sans, Arial, Helvetica, sans-serif';
const XML={'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'};
const text=(v)=>String(v??'').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uD800-\uDFFF\uFFFE\uFFFF]/gu,'').replace(/[&<>"']/g,m=>XML[m]);
const short=(v,n)=>{const ch=[...String(v??'')];return ch.length>n?ch.slice(0,n-1).join('')+'…':ch.join('')};
const coord=v=>String(+v.toFixed(3));
const linear=(x,a,b)=>{const n=Math.max(Math.abs(a),Math.abs(b),Number.MIN_VALUE);return (x/n-a/n)/(b/n-a/n)};
const fmt=(v,precision=5)=>{
 if(v===0||Object.is(v,-0))return '0';
 const mag=Math.abs(v),n=+(v.toPrecision(precision));
 const s=mag>=1e5||mag<1e-3? n.toExponential().replace('e+','e'):String(n);
 return s.replaceAll('-','−');
};
const q=(label,unit)=>unit?label+' ('+unit+')':label;
const inPlot=(x)=>Number.isFinite(x);
const measured=(r)=>r?.status==='ok'&&Number.isFinite(r.value);

function xScale(result){
 const points=result.points??[];
 const valid=points.map((p,i)=>({i,x:p.x})).filter(v=>inPlot(v.x));
 if(!valid.length)return null;
 let lo=Infinity,hi=-Infinity;
 for(const p of valid){lo=Math.min(lo,p.x);hi=Math.max(hi,p.x)}
 const wantsLog=['log','logarithmic'].includes(result.config?.spacing);
 const log=wantsLog&&lo>0;
 const la=Math.log10(lo),lb=Math.log10(hi);
 const trans=x=>log&&lb>la?(Math.log10(x)-la)/(lb-la):linear(x,lo,hi);
 const position=x=>lo===hi?(L+R)/2:L+SPAN*trans(x);
 let interior=[];
 if(lo!==hi){
  if(log&&lb-la>=1.35){
   const step=Math.max(1,Math.ceil((lb-la)/7));
   for(let e=Math.ceil(la/step)*step;e<lb&&interior.length<24;e+=step)interior.push(10**e);
  }else if(log&&lb>la){
   interior=Array.from({length:3},(_,i)=>10**(la+(lb-la)*(i+1)/4));
  }else{
   const n=Math.max(Math.abs(lo),Math.abs(hi),Number.MIN_VALUE),a=lo/n,b=hi/n;
   const desired=(b-a)/6,physical=desired*n;
   const step=(physical>0?nice(physical)/n:nice(desired))||nice(desired);
   for(let j=1+Math.floor(a/step);j*step<b&&interior.length<24;j++)interior.push(j*step*n);
  }
 }
 const marks=[lo];
 for(const v of interior)if(v>lo&&v<hi&&position(v)-position(marks.at(-1))>=100&&R-position(v)>=100)marks.push(v);
 if(hi!==lo)marks.push(hi);
 return {position,marks,valid,log};
}

/* x is in the SVG viewBox coordinates, not CSS or client pixels. A caller
   can invert getScreenCTM; native slider/keyboard navigation needs no map. */
export function sweepSampleAtSVGX29(result,x){
 const scale=xScale(result);
 if(!scale||!Number.isFinite(x))return null;
 let winner=null,distance=Infinity;
 for(const p of scale.valid){
  const d=Math.abs(scale.position(p.x)-x);
  if(d<distance){winner=p.i;distance=d}
 }
 return winner;
}
function nice(raw){
 if(!(raw>0)||!Number.isFinite(raw))return 1;
 const m=10**Math.floor(Math.log10(raw)),n=raw/m;
 return ([1,2,2.5,5,10].find(k=>k>=n)??10)*m||Number.MIN_VALUE;
}
function yScale(values){
 if(!values.length)return null;
 let min=Infinity,max=-Infinity;
 for(const v of values){min=Math.min(min,v);max=Math.max(max,v)}
 const mag=Math.max(Math.abs(min),Math.abs(max))||1;
 let low=min/mag,high=max/mag;
 const delta=high-low,room=delta>0?Math.max(delta*.055,1e-13):.075;
 low-=room;high+=room;
 const desired=(high-low)/4,physical=desired*mag;
 const step=(physical>0?nice(physical)/mag:nice(desired))||nice(desired);
 const start=Math.floor(low/step),end=Math.ceil(high/step);
 const ticks=[];
 for(let j=0;j<12&&start+j<=end;j++){
  const k=(start+j)*step,v=k*mag;
  if(Number.isFinite(v)&&!ticks.some(t=>t.value===v))ticks.push({k,value:v});
 }
 return {start:start*step,end:end*step,mag,ticks};
}
function labels(vals){
 let out=[];
 for(let p=4;p<=16;p+=2){out=vals.map(v=>fmt(v,p));if(new Set(out).size===out.length)break}
 return out;
}
function unitKey(t){return String(t.unit??'').trim()}
function phaseWrap(trace,a,b){
 return ['°','deg'].includes(unitKey(trace).toLowerCase())&&Math.abs(a)<=180&&Math.abs(b)<=180&&Math.abs(a-b)>180;
}
function groupTraces(traces,points){
 const groups=new Map();
 traces.forEach((trace,i)=>{
  const unit=unitKey(trace);
  if(!groups.has(unit))groups.set(unit,[]);
  const count=points.filter(p=>inPlot(p.x)&&measured(p.readings?.[i])).length;
  groups.get(unit).push({trace,i,count});
 });
 return Array.from(groups,([unit,traces])=>({unit,traces}));
}
function series(i){return {color:COLORS[i%COLORS.length],dash:DASH[i%DASH.length],shape:i%3}}
const line=(a,b,c,d,ink,width=1,extra='')=>
 '<line x1="'+coord(a)+'" y1="'+coord(b)+'" x2="'+coord(c)+'" y2="'+coord(d)+'" stroke="'+ink+'" stroke-width="'+width+'"'+extra+'/>';
function glyph(x,y,style,r=3,extra=''){
 const a=coord(x),b=coord(y),color=style.color,base=' fill="'+color+'" stroke="#fff" stroke-width=".9"'+extra;
 if(style.shape===1)return '<rect x="'+coord(x-r)+'" y="'+coord(y-r)+'" width="'+(r*2)+'" height="'+(r*2)+'"'+base+'/>';
 if(style.shape===2)return '<path d="M '+coord(x-r)+' '+b+' L '+a+' '+coord(y-r)+' L '+coord(x+r)+' '+b+' L '+a+' '+coord(y+r)+' Z"'+base+'/>';
 return '<circle cx="'+a+'" cy="'+b+'" r="'+r+'"'+base+'/>';
}
const print=(x,y,copy,{at='start',size=14,color='#1a2b35',weight=400}={})=>
 '<text x="'+coord(x)+'" y="'+coord(y)+'" fill="'+color+'" font-size="'+size+'" font-weight="'+weight+'" text-anchor="'+at+'">'+text(copy)+'</text>';
const dash=style=>style.dash?' stroke-dasharray="'+style.dash+'"':'';

export function sweepSVG29(result,{cursor=null,embedded=false}={}){
 const points=result.points??[],traces=result.traces??[];
 const scale=xScale(result),groups=groupTraces(traces,points);
 const label=result.parameter?.label??'Parameter',unit=result.parameter?.unit??'',parameter=q(label,unit);
 const selected=scale&&Number.isInteger(cursor)&&points[cursor]&&inPlot(points[cursor].x)?points[cursor]:null;
 const inks={muted:'#4b626f',grid:'#dfE7eb',zero:'#9aaeb9',axis:'#8da1ac'};
 let y=embedded?4:80,available=0;
 const content=[];
 // The dialog already names the plot and exposes the sample on its slider.
 if(!embedded){
  content.push(print(30,32,'Parameter sweep',{size:24,weight:650}),
   print(30,57,(points.length+' simulated '+(points.length===1?'sample':'samples')),{size:14,color:inks.muted}));
  if(selected)content.push(print(R,32,'Sample '+(cursor+1)+' of '+points.length+': '+fmt(selected.x)+(unit?' '+unit:''),{at:'end',size:13,color:'#135986',weight:600}));
 }
 if(!scale||!groups.length){
  content.push(print(30,y+30,'No results to plot.',{size:16,color:inks.muted}));y+=55;
 }else{
  const xlabels=labels(scale.marks),xticks=scale.marks.map((value,i)=>({value,label:xlabels[i]}));
  for(const [index,group] of groups.entries()){
   const items=group.traces,rows=Math.ceil(items.length/2);
   const top=y+29+rows*24,bottom=top+147;
   const left=L-12,legendWidth=SPAN/2,stats=[];
   const numbers=[];
   for(const {trace,i,count} of items){
    const j=stats.length,lx=L+(j%2)*legendWidth,ly=y+26+Math.floor(j/2)*24,sty=series(i);
    available+=count;
    stats.push([trace,i,sty]);
    content.push(line(lx,ly-5,lx+29,ly-5,sty.color,2,dash(sty)));
    content.push(glyph(lx+14,ly-5,sty,3.1));
    content.push(print(lx+36,ly,short(trace.label??trace.key??'Trace',30),{size:13,weight:550}));
    if(!embedded||count<points.length)content.push(print(lx+legendWidth-14,ly,count+'/'+points.length,{at:'end',size:11,color:inks.muted}));
    for(const p of points){const r=p.readings?.[i];if(inPlot(p.x)&&measured(r))numbers.push(r.value)}
   }
   if(group.unit)content.push(print(left,top-13,short(group.unit,14),{at:'end',size:12,weight:600,color:inks.muted}));
   const ys=yScale(numbers);
   const yy=v=>bottom-(bottom-top)*(v/ys.mag-ys.start)/(ys.end-ys.start);
   for(const tick of xticks){
    const xx=scale.position(tick.value);
    content.push(line(xx,top,xx,bottom,inks.grid));
    if(index===groups.length-1)content.push(print(xx,bottom+22,tick.label,{at:'middle',size:12,color:inks.muted}));
   }
   if(ys){
    const ylabels=labels(ys.ticks.map(t=>t.value));
    ys.ticks.forEach(({value},i)=>{
     const yy0=yy(value);
     content.push(line(L,yy0,R,yy0,value===0?inks.zero:inks.grid,value===0?1.2:1));
     content.push(print(left,yy0+4,ylabels[i],{at:'end',size:12,color:inks.muted}));
    });
   }else content.push(print((L+R)/2,(top+bottom)/2+4,'No valid readings',{at:'middle',size:15,color:inks.muted}));
   content.push(line(L,top,L,bottom,inks.axis),line(L,bottom,R,bottom,inks.axis));
   if(selected){
    const xx=scale.position(selected.x);
    content.push(line(xx,top,xx,bottom,'#66889e',1.5,' stroke-dasharray="5 4" data-cursor="'+cursor+'"'));
   }
   if(ys)for(const [trace,i,style] of stats){
    let d='',previous=null,markers='';
    points.forEach((p,j)=>{
     const r=p.readings?.[i];
     if(!inPlot(p.x)||!measured(r)){previous=null;return}
     const xx=scale.position(p.x),py=yy(r.value);
     const joined=previous!==null&&!phaseWrap(trace,previous,r.value);
     d+=(joined?' L ':' M ')+coord(xx)+' '+coord(py);
     markers+=glyph(xx,py,style,j===cursor?5:points.length>80?2.7:3.3,' data-sample="'+j+'"');
     previous=r.value;
    });
    if(d)content.push('<g data-trace="'+i+'"><title>'+text(trace.label??trace.key??'Trace')+'</title><path fill="none" stroke="'+style.color+'" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"'+dash(style)+' d="'+d.trim()+'"/>'+markers+'</g>');
   }
   y=bottom+23;
  }
  content.push(print((L+R)/2,y+22,short(parameter,65)+(scale.log?', log scale':''),{at:'middle',size:15,weight:600}));
  y+=40;
 }
 const missing=traces.length*points.length-available;
 const missingText=missing+' '+(missing===1?'reading':'readings')+' unavailable';
 if(!embedded){
  content.push(line(30,y,R,y,'#d8e1e6'));
  content.push(print(30,y+21,'Markers show simulated values. Lines join neighboring samples only.',{size:12,color:inks.muted}));
  if(missing)content.push(print(R,y+21,missingText,{at:'end',size:12,color:inks.muted}));
 }
 const height=y+(embedded?0:35);
 return '<svg xmlns="http://www.w3.org/2000/svg" class="sweep29-chart" viewBox="0 0 '+W+' '+height+'" width="'+W+'" height="'+height+'" role="img" aria-label="'+text('Parameter sweep: '+parameter)+'" font-family="'+FONT+'"><title>'+text('Parameter sweep: '+parameter)+'</title><desc>'+text((scale?.log?'Logarithmic':'Linear')+' horizontal scale. Traces: '+traces.map(t=>q(t.label??t.key??'Trace',t.unit)).join('; ')+'. '+missingText+'.')+'</desc><rect width="100%" height="100%" fill="#ffffff"/>'+content.join('')+'</svg>';
}
