import {runStepTransient} from './transient23.mjs';

const W=680,H=304, L=61,R=654,T=24,B=259;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const nice=(x)=>{const e=10**Math.floor(Math.log10(x));return [1,2,2.5,5,10].find(m=>m*e>=x)*e;};
const round=(x)=>Number.isFinite(x)?Number(x.toPrecision(4)).toLocaleString('en-US',{maximumFractionDigits:10}).replace(/^-/,'−'):'—';
const voltage=x=>Number.isFinite(x)?Math.abs(x)>0&&Math.abs(x)<.001?round(x*1e6)+' µV':Math.abs(x)>0&&Math.abs(x)<1?round(x*1e3)+' mV':round(x)+' V':'Not patched';
const topology=s=>JSON.stringify([s.mode,s.components.map(({id,type,params})=>[id,type,type==='switch'?!!params?.closed:null]),s.wires]);
const signature=s=>JSON.stringify([s.mode,s.power,s.components.map(({id,type,params})=>[id,type,params]),s.wires]);
function warn(s){
 if(s.mode!=='dc')return 'Set the board to DC.';
 if(!s.power)return 'Turn on Bench power.';
 if(!s.components.some(x=>x.type==='scope'))return 'Add an oscilloscope and connect both inputs of a channel.';
 return '';
}
function plot(samples, index, milliseconds, reference){
 const data=samples?.length?samples:[], maxX=data.at(-1)?.timeS??milliseconds/1000;
 let extrema=[...data,...(reference||[])].flatMap(s=>[s.aV,s.bV]).filter(Number.isFinite);
 const peak=extrema.length?Math.max(...extrema):0, trough=extrema.length?Math.min(...extrema):0;
 const span=nice(Math.max(peak-trough,Math.abs(peak)*.12,1e-9) || 1);
 const delta=!extrema.length||!peak&&!trough?1:span/5;
 const high=!extrema.length||!peak&&!trough?1:Math.max(delta,Math.ceil(peak/delta)*delta+delta*.15);
 const low=!extrema.length||!peak&&!trough?-.2:Math.min(0,Math.floor(trough/delta)*delta)-delta*.15;
 const x=t=>L+(R-L)*t/maxX, y=v=>B-(B-T)*(v-low)/(high-low);
 const toPath=(key,points=data)=>{let path='',up=true;for(const t of points){if(!Number.isFinite(t[key])){up=true;continue;}path+=(up?'M':'L')+x(t.timeS).toFixed(2)+' '+y(t[key]).toFixed(2);up=false;}return path;};
 let a='',b='',traces='';
 for(let i=0;i<=5;i++){const tx=L+(R-L)*i/5, n=maxX*i*200; a+=`<path class="gt23-grid" d="M${tx} ${T}V${B}"/><text x="${tx}" y="${B+21}" text-anchor="middle">${round(n)}</text>`;}
 const useful=Math.floor(high/delta);
 for(let j=Math.ceil(low/delta);j<=useful&&j<20;j++){const v=j*delta, yy=y(v);b+=`<path class="${j===0?'gt23-zero':'gt23-grid'}" d="M${L} ${yy}H${R}"/><text x="${L-8}" y="${yy+4}" text-anchor="end">${round(v)}</text>`;}
 for(const key of ['aV','bV']){if(reference){const p=toPath(key,reference);if(p)traces+=`<path class="gt23-trace gt23-${key[0]} gt23-reference" d="${p}"/>`;}const p=toPath(key);if(p)traces+=`<path class="gt23-trace gt23-${key[0]}" d="${p}"/>`;}
 const current=data[index];
 const cursor=current?`<path class="gt23-marker" d="M${x(current.timeS)} ${T}V${B}"/>`+['aV','bV'].filter(k=>Number.isFinite(current[k])).map(k=>`<circle class="gt23-dot gt23-${k[0]}" cx="${x(current.timeS)}" cy="${y(current[k])}" r="4"/>`).join(''):'';
 return `<path class="gt23-grid" d="M${L} ${T}H${R}V${B}H${L}Z"/>${a}${b}${traces}${cursor}<text x="${L}" y="15">Voltage · V</text><text x="${R}" y="300" text-anchor="end">Time after step · ms</text>`;
}
function download(samples){
 const uri=URL.createObjectURL(new Blob([['time_s,scope_A_V,scope_B_V',...samples.map(({timeS,aV,bV})=>[timeS,aV??'',bV??''].join(','))].join('\n')+'\n'],{type:'text/csv;charset=utf-8'}));
 const anchor=document.createElement('a');anchor.href=uri;anchor.download='galvani-step-response.csv';document.body.append(anchor);anchor.click();anchor.remove();setTimeout(()=>URL.revokeObjectURL(uri),1800);
}
export function mountTransient(host,{getState}){
 host.classList.add('gt23');
 host.innerHTML=`
 <div class="gt23-controls">
   <label for="gt23-duration">Capture window <span><input id="gt23-duration" data-step="duration" type="number" inputmode="decimal" min=".0001" max="60000" step="any" value="5" required> <i>ms</i></span></label>
   <button type="button" data-step="suggest">Suggest window</button>
   <button type="button" data-step="run" class="gt23-primary">Run step response</button>
 </div>
 <p class="gt23-message" data-step="status" role="status" aria-live="polite"></p>
 <figure class="gt23-screen">
   <figcaption><span><b>OSC</b> Step response</span><span data-step="state" aria-live="polite">READY</span></figcaption>
   <svg class="gt23-graph" viewBox="0 0 ${W} ${H}" role="img" aria-label="Oscilloscope voltage versus time"></svg>
   <div class="gt23-legend"><span><i></i> CH A <small data-step="a-summary"></small></span><span><i></i> CH B <small data-step="b-summary"></small></span></div>
 </figure>
 <section class="gt23-measure" aria-label="Sample cursor">
   <div class="gt23-metrics">
     <div><span>Cursor time</span><b data-step="time">—</b></div>
     <div><span>Channel A</span><b data-step="a">—</b></div>
     <div><span>Channel B</span><b data-step="b">—</b></div>
   </div>
   <label for="gt23-cursor">Sample cursor<input type="range" id="gt23-cursor" data-step="cursor" min="0" max="1" step="1" value="0" disabled></label>
   <div class="gt23-actions"><button type="button" data-step="pin" disabled>Pin reference</button><button type="button" data-step="csv" disabled>Export CSV</button></div>
   <p class="gt23-reference-note" data-step="reference-note" hidden></p>
 </section>
 <details class="gt23-note"><summary>Capture notes</summary><p>The 0 ms sample precedes the step. Capacitors and inductors start with no stored energy. Peaks between samples are not shown.</p></details>`;
 const q=s=>host.querySelector('[data-step="'+s+'"]'), graph=host.querySelector('.gt23-graph');
 const duration=q('duration'), slider=q('cursor'), run=q('run'), suggestion=q('suggest'), status=q('status');
 let capture=null,key=null,capturedDuration=null,reference=null,hasEdited=false,lastRendered=null;
 function suggested(s){
  const R=s.components.filter(p=>p.type==='resistor').map(p=>p.params?.resistance).filter(n=>n>0);
  const C=s.components.filter(p=>p.type==='capacitor').map(p=>p.params?.capacitance).filter(n=>n>0);
  const L=s.components.filter(p=>p.type==='inductor').map(p=>p.params?.inductance).filter(n=>n>0);
  const tau=Math.max(...R.flatMap(r=>[...C.map(c=>r*c),...L.map(l=>l/r*(C.length?2:1))]),...L.flatMap(l=>C.map(c=>Math.PI*Math.sqrt(l*c))),0);
  return tau>0?clamp(Number((tau*6000).toPrecision(3)),.0001,60000):5;
 }
 function paint(){
  const data=capture?.samples,index=+slider.value,s=data?.[index],seconds=s?.timeS;
  const matches=Boolean(reference&&capture&&reference.duration===capturedDuration&&reference.topology===topology(getState()));
  graph.innerHTML=plot(data,index,duration.valueAsNumber>0?duration.valueAsNumber:5,matches?reference.samples:null);
  q('reference-note').hidden=!reference;
  q('reference-note').textContent=matches?'Faint traces show the reference. The CSV contains only the current capture.':capture?'Reference hidden: wiring or capture window changed.':'Run another capture with the same wiring and window to show the reference.';
  q('pin').textContent=reference?'Remove reference':'Pin reference';
  q('pin').disabled=!data?.length&&!reference;
  graph.setAttribute('aria-label',data?.length?'Voltage after the DC step. Move the cursor to read each sample.':'No trace. Run the step response.');
  q('time').textContent=s?round(seconds*1000)+' ms':'—';
  q('a').textContent=s?voltage(s.aV):'—';q('b').textContent=s?voltage(s.bV):'—';
  for(const channel of ['a','b']){
   const v=data?.map(row=>row[channel+'V']).filter(Number.isFinite);
   const peak=v?.length?v.reduce((max,x)=>Math.abs(x)>Math.abs(max)?x:max,0):null;
   q(channel+'-summary').textContent=v?.length?'· Sampled peak '+voltage(peak)+' · End '+voltage(v.at(-1)):'';
  }
  if(s)slider.setAttribute('aria-valuetext',`${round(seconds*1000)} ms, channel A ${voltage(s.aV)}, channel B ${voltage(s.bV)}`);
 }
 function clear(){capture=null;key=null;capturedDuration=null;slider.disabled=true;slider.value='0';q('csv').disabled=true;paint();}
 function refresh(){
  const s=getState(), mark=signature(s), message=warn(s), invalid=!duration.checkValidity();
  if(!hasEdited&&lastRendered!==mark&& !capture)duration.value=String(suggested(s));
  lastRendered=mark;
  const stale=capture&&(key!==mark||capturedDuration!==duration.valueAsNumber);
  if(stale)clear();
  run.disabled=Boolean(message)||invalid;
  q('state').textContent=capture?`${capture.samples.length} samples`:run.disabled?'CHECK SETUP':'READY';
  if(stale||message||invalid||!capture)
   status.textContent=message||(invalid?'Enter a capture window from 0.0001 to 60,000 ms.':stale?'Bench or capture window changed. Run the step again.':'');
  q('status').classList.toggle('gt23-error',Boolean(message)||invalid);
  paint();
 }
 function acquire(){
  clear();
  let s=getState();
  try {
   if(!duration.checkValidity())throw Error('Enter a capture window from 0.0001 to 60,000 ms.');
   capture=runStepTransient(s,{durationS:duration.valueAsNumber/1000,sampleCount:401});
   if(!capture?.samples?.length)throw Error(capture?.message||'No samples returned. Check the circuit and try again.');
   key=signature(s);capturedDuration=duration.valueAsNumber;
   slider.max=String(capture.samples.length-1);slider.value=String(Math.round((capture.samples.length-1)/5));
   slider.disabled=false;q('csv').disabled=false;
   status.textContent='';
   status.classList.remove('gt23-error');q('state').textContent=`${capture.samples.length} samples`;paint();
  }catch(e){clear();q('state').textContent='CHECK SETUP';status.textContent=e?.message||'Step response could not be calculated.';status.classList.add('gt23-error');}
 }
 run.addEventListener('click',acquire);
 duration.addEventListener('input',()=>{hasEdited=true;refresh();});
 suggestion.addEventListener('click',()=>{hasEdited=false;lastRendered=null;clear();refresh();});
 slider.addEventListener('input',paint);
 q('pin').addEventListener('click',()=>{
  if(reference)reference=null;
  else if(capture)reference={topology:topology(getState()),duration:capturedDuration,samples:capture.samples};
  paint();
 });
 q('csv').addEventListener('click',()=>{if(capture&&key===signature(getState()))download(capture.samples);});
 graph.addEventListener('click',e=>{
  if(!capture||!graph.getScreenCTM())return;
  const x=new DOMPoint(e.clientX,e.clientY).matrixTransform(graph.getScreenCTM().inverse()).x;
  slider.value=String(Math.round(clamp((x-L)/(R-L),0,1)*(capture.samples.length-1)));
  paint();
 });
 return {refresh,render:refresh,reset(){hasEdited=false;lastRendered=null;reference=null;clear();refresh();}};
}
