/** Compact, measured-coordinate plot. Axes are signed SI, not capture indices. */
import {measuredPoints,measuredSeries} from './notebook26-data.mjs';
const ns='http://www.w3.org/2000/svg';
function el(tag,parent,attrs={},content=''){
  const e=document.createElementNS(ns,tag);
  for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);
  if(content)e.textContent=content;parent.append(e);return e;
}
const rounded=n=>Number(n.toPrecision(4));
const number=n=>n===0?'0':String(rounded(n)).replace('-','−');
function scale(values,minAt,maxAt){
  const low=Math.min(...values),high=Math.max(...values),span=high-low;
  // Divide before subtracting to keep the graph finite even for wide SI ranges.
  const normal=Math.max(Math.abs(low),Math.abs(high),1e-300);
  const normalizedLow=low/normal,normalizedHigh=high/normal;
  const padding=span>0?(normalizedHigh-normalizedLow)*.1:.2;
  const min=normalizedLow-padding,max=normalizedHigh+padding;
  const value=n=>minAt+(maxAt-minAt)*((n/normal-min)/(max-min));
  const ticks=span===0?[low]:[low,(low/2+high/2),high];
  return {value,ticks};
}
export function mountNotebookPlot(details){
  const controls=document.createElement('div');controls.className='m24-selects';details.append(controls);
  function control(title){
    const label=document.createElement('label'),text=document.createElement('span'),s=document.createElement('select');
    text.textContent=title;label.append(text,s);controls.append(label);return s;
  }
  const x=control('X measurement'),y=control('Y measurement');
  x.dataset.xyX='';y.dataset.xyY='';
  const chart=document.createElement('div'),desc=document.createElement('p');
  desc.className='m24-note';desc.dataset.xyNote='';desc.setAttribute('role','status');
  details.append(chart,desc);
  let data=[],active=null,all=[];
  const getView=()=>({x:x.value,y:y.value});
  function label(s){
    const {row:r}=s;
    const basic=[r.instrument,r.channel,r.mode,r.frequency==null?'':number(r.frequency)+' Hz',r.unit||'unitless'].filter(Boolean).join(' · ');
    const siblings=all.filter(v=>JSON.stringify([v.row.instrument,v.row.channel,v.row.mode,v.row.frequency,v.row.unit])===
      JSON.stringify([r.instrument,r.channel,r.mode,r.frequency,r.unit])).length;
    return basic+(siblings>1?' · setup '+[...s.revisions].join(', '):'');
  }
  function draw(){
    chart.replaceChildren();
    const {points,missing}=measuredPoints(data,active?.run,x.value,y.value);
    if(!x.value||!y.value||x.value===y.value){
      desc.textContent='Select two different readings from this run.';return;
    }
    if(!points.length){
      desc.textContent='No capture contains both selected readings. '+(missing?missing+' unpaired '+(missing===1?'capture':'captures')+' excluded.':'');return;
    }
    const xItem=all.find(s=>s.key===x.value),yItem=all.find(s=>s.key===y.value);
    const axisName=({row:r})=>[r.instrument,r.channel].filter(Boolean).join(' ')+' ('+(r.unit||'unitless')+')';
    const X=axisName(xItem),Y=axisName(yItem),L=78,R=555,T=37,B=165,W=575,H=210;
    const sx=scale(points.map(p=>p.x),L,R),sy=scale(points.map(p=>p.y),B,T);
    const svg=el('svg',chart,{
      viewBox:'0 0 '+W+' '+H,role:'img','aria-label':Y+' versus '+X+', '+points.length+' pairs from the same run'
    });
    svg.dataset.notebookXy='';
    const labels=el('g',svg,{'aria-hidden':'true'});
    for(const t of sx.ticks){
      const xx=sx.value(t);
      el('line',svg,{x1:xx,x2:xx,y1:T,y2:B,class:'nb26-grid'});
      el('text',labels,{x:xx,y:B+17},number(t));
    }
    for(const t of sy.ticks){
      const yy=sy.value(t);
      el('line',svg,{x1:L,x2:R,y1:yy,y2:yy,class:'nb26-grid'});
      el('text',labels,{x:L-7,y:yy+4,class:'nb26-tick-y'},number(t));
    }
    el('path',svg,{d:'M '+L+' '+T+' V '+B+' H '+R,class:'nb26-axis'});
    el('text',labels,{x:L+((R-L)/2),y:B+37,class:'nb26-axis-label'},X);
    el('text',labels,{x:L+((R-L)/2),y:17,class:'nb26-axis-label'},Y);
    for(const p of points){
      const dot=el('circle',svg,{cx:sx.value(p.x),cy:sy.value(p.y),r:4.6,class:'nb26-point',
        'data-capture':p.capture,'data-x':p.x,'data-y':p.y});
      el('title',dot,{},'Capture '+p.capture+': '+number(p.x)+' '+xItem.row.unit+', '+number(p.y)+' '+yItem.row.unit);
    }
    desc.textContent=points.length+' paired '+(points.length===1?'capture':'captures')+'.'+
      (missing?' '+missing+' unpaired '+(missing===1?'capture':'captures')+' excluded, not counted as zero.':'')+
      ' Each point uses both readings from one capture.';
  }
  function render(samples,selected,saved){
    data=samples;active=selected;all=measuredSeries(samples,selected?.run);
    const view=saved??getView(),oldX=view.x,oldY=view.y;
    details.hidden=all.length<2;
    if(details.hidden){x.replaceChildren();y.replaceChildren();chart.replaceChildren();return}
    for(const s of [x,y])s.replaceChildren(...all.map(info=>new Option(label(info),info.key)));
    const keep=k=>k&&all.some(s=>s.key===k);
    x.value=keep(oldX)?oldX:(all.find(s=>s.row.unit==='A')??all[0]).key;
    y.value=keep(oldY)?oldY:(all.find(s=>s.key!==x.value&&s.row.unit==='W')??all.find(s=>s.key!==x.value)).key;
    draw();
  }
  x.addEventListener('change',draw);y.addEventListener('change',draw);
  return {render,getView};
}
