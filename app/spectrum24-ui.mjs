import {analyzeHarmonics,stepSpectra,spectrumCsv} from './spectrum24.mjs';

const pick=(root,key)=>root.querySelector('[data-spectrum="'+key+'"]');
const fmt=(v,p=4)=>!Number.isFinite(v)?'—':v!==0&&(Math.abs(v)<1e-5||Math.abs(v)>=1e9)?Number(v.toPrecision(p)).toExponential():Number(v.toPrecision(p)).toLocaleString('en-US',{maximumFractionDigits:10});
const hz=v=>v>=1e6?fmt(v/1e6)+' MHz':v>=1000?fmt(v/1000)+' kHz':fmt(v)+' Hz';
function outCsv(text,name){
 const url=URL.createObjectURL(new Blob([text],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');
 a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);
}
const svgNS='http://www.w3.org/2000/svg';
function draw(svg,rows,channel,mode,index){
 const rect={l:57,r:616,t:22,b:179};
 const data=rows.map(r=>[r.frequencyHz,mode==='ac'?r[channel]:r.peakV]);
 const max=data.reduce((m,r)=>Math.max(m,r[1]??0),0),ceil=max>0?max*1.14:1;
 const xmax=data.at(-1)?.[0]||1, w=rect.r-rect.l,h=rect.b-rect.t;
 const x=f=>rect.l+f/xmax*w,y=v=>rect.b-v/ceil*h;
 const add=(tag,attr={},textContent)=>{const e=document.createElementNS(svgNS,tag);for(const [k,v] of Object.entries(attr))e.setAttribute(k,String(v));if(textContent!=null)e.textContent=textContent;svg.append(e);return e;};
 svg.replaceChildren();
 const p=(x1,y1,x2,y2,cls)=>add('line',{x1,y1,x2,y2,class:cls});
 for(let j=0;j<=4;j++){
   const yy=rect.t+h*j/4;p(rect.l,yy,rect.r,yy,'sp24-gridline');
   add('text',{x:rect.l-9,y:yy+4,'text-anchor':'end'},fmt(ceil*(1-j/4),2));
 }
 const ticks=mode==='ac'?[0,...[1,5,10,15,25,35,40,51].filter(n=>n<=rows.length)]:[0,1,2,3,4].map(n=>xmax*n/4);
 for(const tick of ticks){const px=mode==='ac'?rect.l+w*tick/(rows.length||1):x(tick);p(px,rect.t,px,rect.b,'sp24-gridline');add('text',{x:px,y:rect.b+19,'text-anchor':'middle'},mode==='ac'?String(tick):fmt(tick/(xmax>=1000?1000:1),3));}
 if(data.length){
  if(mode==='ac'){
   const bw=Math.max(2,Math.min(14,w/Math.max(10,data.length)*.48));
   data.forEach(([f,v],k)=>{if(v>0)add('rect',{x:x(f)-bw/2,y:y(v),width:bw,height:Math.max(.9,rect.b-y(v)),class:k===index?'sp24-selected':'sp24-bar'});});
  }else{
   const line=data.map(([f,v],i)=>(i?'L':'M')+x(f).toFixed(2)+' '+y(v).toFixed(2)).join(' ');
   add('path',{d:line+' L'+x(xmax)+' '+rect.b+' H'+x(data[0][0])+' Z',class:'sp24-area'});
   add('path',{d:line,class:'sp24-line'});
  }
  if(data[index]){const [f,v]=data[index];p(x(f),rect.t,x(f),rect.b,'sp24-cursor');add('circle',{cx:x(f),cy:y(v),r:3.8,class:'sp24-dot'});}
 }
 add('text',{x:rect.l,y:12},mode==='ac'?'V RMS':'V peak');
 add('text',{x:rect.r,y:222,'text-anchor':'end'},mode==='ac'?'Harmonic order':xmax>=1000?'Frequency · kHz':'Frequency · Hz');
 svg.setAttribute('aria-label',data.length?'Voltage spectrum. Use the cursor to read exact values.':'No spectrum');
}
export function openSpectrum24({getState,anchor}){
 const existing=document.getElementById('spectrum24-dialog');if(existing?.open)return;existing?.remove();
 const d=document.createElement('dialog');d.id='spectrum24-dialog';d.className='sp24';d.setAttribute('aria-labelledby','sp24-title');
 const board=getState(),ac=board.mode==='ac',chanNames=['A','B'];
 d.innerHTML=`
 <header class="sp24-header"><div><h2 id="sp24-title">Spectrum analyzer</h2></div><button type="button" data-spectrum="close" aria-label="Close spectrum analyzer">Close</button></header>
 <div class="sp24-controls">
 <label>Scope<select data-spectrum="scope"></select></label>
 <label>Channel<select data-spectrum="channel"><option value="A">CH A</option><option value="B">CH B</option></select></label>
 ${ac?'<label>Test signal<select data-spectrum="stimulus"><option value="square">Square</option><option value="triangle">Triangle</option><option value="sine">Sine</option></select></label><label>Highest harmonic<select data-spectrum="orders"><option>15</option><option>25</option><option>40</option><option>51</option></select></label>':'<label>Window<select data-spectrum="window"><option value="hann">Hann</option><option value="rectangular">Rectangular</option></select></label><label>Capture length (ms)<input data-spectrum="duration" type="number" min="0.0001" max="60000" step="any" value="5"></label>'}
 <button type="button" class="sp24-primary" data-spectrum="acquire">${ac?'Run test':'Capture step'}</button></div>
 <div class="sp24-display"><div class="sp24-display-head"><span>${ac?'Harmonic levels':'Step spectrum'}</span><span data-spectrum="badge">READY</span></div>
 <svg data-spectrum="graph" viewBox="0 0 638 229" role="img"></svg></div>
 <p data-spectrum="status" class="sp24-status" role="status" aria-live="polite"></p>
 <div class="sp24-metrics" data-mode="${ac?'ac':'dc'}">${(ac?[['fundamental','Fundamental RMS'],['thd','THD / fundamental'],['thd-total','THD / total AC'],['rms','RMS through highest harmonic']]:[['mean','Record mean'],['spacing','Bin spacing'],['enbw','Window ENBW']]).map(([id,label])=>'<div><span>'+label+'</span><strong data-spectrum="'+id+'">—</strong></div>').join('')}</div>
 <div class="sp24-cursorbar"><label>${ac?'Order':'Bin'} cursor<input type="range" data-spectrum="bin" min="0" max="1" step="1" value="0" disabled></label><output data-spectrum="reading">—</output><button data-spectrum="csv" type="button" disabled>Export CSV</button></div>
 <details class="sp24-method"><summary>Measurement method</summary>${ac?'<ul><li>The test keeps the selected source’s fundamental RMS. Square and triangle inputs have odd harmonics only. The bench is unchanged.</li><li>THD divides the combined RMS of harmonics 2 through the selected order by fundamental RMS or by total AC RMS.</li><li>The circuit is linear: the plot shows filtering of the test signal, not distortion generated by a component.</li></ul>':'<ul><li>512 samples of the zero-energy DC step, starting just before the step. The mean is removed for the FFT and reported separately.</li><li>One-sided, window-corrected peak voltage, not power density. The Nyquist bin is not doubled.</li><li>Bin spacing is sample rate ÷ 512; ENBW is equivalent noise bandwidth. There is no anti-alias filter, and off-bin frequencies spread across bins.</li></ul>'}</details>`;
 document.body.append(d);const q=k=>pick(d,k);
 const scopes=board.components.filter(p=>p.type==='scope');for(const s of scopes)q('scope').add(new Option(s.id,s.id));if(!scopes.length)q('scope').add(new Option('No scope',''));q('scope').disabled=scopes.length<2||!ac;
 let result=null,channel='B';q('channel').value=channel;
 let index=0;
 const set=(k,v)=>{const el=q(k);if(el)el.textContent=v;};
 const status=(s,err=false)=>{set('status',s);q('status').dataset.error=String(err);};
 const clear=()=>{result=null;for(const k of ['fundamental','thd','thd-total','rms','mean','spacing','enbw','reading'])set(k,'—');q('csv').disabled=q('bin').disabled=true;q('bin').value=0;set('badge','READY');draw(q('graph'),[],channel,ac?'ac':'dc',0);};
 function render(){
  if(!result)return;
  const rows=ac?result.rows:result.data[channel]?.rows;
  if(!rows?.length){status('Channel '+channel+' is not patched.',true);return;}
  index=Math.max(0,Math.min(index,rows.length-1));q('bin').max=rows.length-1;q('bin').value=index;q('bin').disabled=q('csv').disabled=false;
  const row=rows[index];
  if(ac){const m=result.metrics[channel];
   set('fundamental',fmt(m.fundamentalRms)+' V');set('thd',m.thd===null?'Undefined':fmt(m.thd)+'%');set('thd-total',m.thdTotal===null?'Undefined':fmt(m.thdTotal)+'%');set('rms',fmt(m.rms)+' V');
   set('badge','CH '+channel+' · RMS');set('reading','H'+row.order+' · '+hz(row.frequencyHz)+' · '+fmt(row[channel])+' V RMS');
   status(result.sourceId+' · '+hz(result.f0Hz)+' fundamental · H1–H'+result.orders+' · '+result.stimulus+' test');
  }else{const a=result.data[channel];
   set('mean',fmt(a.mean)+' V');set('spacing',hz(a.binHz));set('enbw',hz(a.enbwHz));set('badge','CH '+channel+' · PEAK');
   set('reading','Bin '+row.bin+' · '+hz(row.frequencyHz)+' · '+fmt(row.peakV)+' V peak');
   status('512 samples at '+hz(a.sampleRateHz)+' · Nyquist '+hz(a.nyquistHz)+' · '+a.window+' window');
  }
  q('bin').setAttribute('aria-valuetext',q('reading').textContent);draw(q('graph'),rows,channel,ac?'ac':'dc',index);
 }
 function capture(){
  clear();try{
   const b=getState();
   const fresh=ac?analyzeHarmonics(b,{stimulus:q('stimulus').value,orders:Number(q('orders').value),scopeId:q('scope').value}):stepSpectra(b,{durationMs:q('duration').valueAsNumber,window:q('window').value});
   const active=ac?fresh.metrics:fresh.data;
   Array.from(q('channel').options).forEach(o=>o.disabled=!active[o.value]);
   if(!active[channel])channel=chanNames.find(c=>active[c]);q('channel').value=channel;
   result=fresh;index=ac?0:(fresh.data[channel].peak?.bin??1)-1;render();
  }catch(e){clear();set('badge','CHECK SETUP');status(e.message,true);}
 }
 q('close').addEventListener('click',()=>d.close());
 d.addEventListener('close',()=>{d.remove();if(anchor?.isConnected)anchor.focus();},{once:true});
 q('acquire').addEventListener('click',capture);
 q('channel').addEventListener('change',()=>{channel=q('channel').value;render();});
 for(const key of ['scope','stimulus','orders','window'])q(key)?.addEventListener('change',capture);
 q('duration')?.addEventListener('input',()=>{clear();status('Capture the step again to use the new length.');});
 q('bin').addEventListener('input',()=>{index=Number(q('bin').value);render();});
 q('graph').addEventListener('click',e=>{
   if(!result || !q('graph').getScreenCTM())return;
   const x=new DOMPoint(e.clientX,e.clientY).matrixTransform(q('graph').getScreenCTM().inverse()).x;
   const count=ac?result.rows.length:result.data[channel].rows.length;
   index=Math.max(0,Math.min(count-1,Math.round((x-57)/(616-57)*count)-1));render();
 });

 q('csv').addEventListener('click',()=>{if(result)outCsv(spectrumCsv(result,channel),'galvani-'+(ac?'harmonics':'step-spectrum-'+channel)+'.csv');});
 d.showModal();capture();
}
