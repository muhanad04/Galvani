// Two isolated, ideal three-phase training sources. No bench mutation or breaker model.
export const wrapDegrees = a => ((a + 180) % 360 + 360) % 360 - 180;
export function synchroscopeReading({angle=0, slip=0, elapsed=0, ratio=1, gridHz=50, gridV=120, sequence='ABC'}={}) {
  if (![angle,slip,elapsed,ratio,gridHz,gridV].every(Number.isFinite) || elapsed<0 || ratio<0 || gridV<=0 || gridHz<=0 || gridHz+slip<=0 || !['ABC','ACB'].includes(sequence)) throw new RangeError('Invalid simulated source values.');
  const phase=wrapDegrees(angle + 360*slip*elapsed), genV=ratio*gridV, magnitudes=[0,-120,120].map((gridOffset,i)=>{
    const sourceOffset = sequence==='ABC' ? gridOffset : [0,120,-120][i];
    const rad=(phase+sourceOffset-gridOffset)*Math.PI/180;
    return Math.hypot(genV*Math.cos(rad)-gridV,genV*Math.sin(rad));
  });
  return {phase,genV,gridHz,genHz:gridHz+slip,direction:slip>0?'fast':slip<0?'slow':'steady',period:slip===0?null:1/Math.abs(slip),magnitudes,phaseDefined:genV>0};
}
const signed=(x,n=1)=>(x>0?'+':'')+x.toFixed(n).replace(/^-0(?:\.0+)?$/,v=>v.slice(1)).replace('-','−');
const decimal=(x,n=1)=>x.toFixed(n).replace('-','−');
const point=(deg,r)=>[130+Math.sin(deg*Math.PI/180)*r,130-Math.cos(deg*Math.PI/180)*r];
const pair=(deg,r)=>point(deg,r).map(i=>i.toFixed(2)).join(' ');
function dial(){
  const ticks=Array.from({length:60},(_,i)=>{
    const d=i*6,r=i%5?96:88;return '<path d="M'+pair(d,r)+' L'+pair(d,101)+'" stroke-width="'+(i%5?1:2)+'"/>';
  }).join('');
  return '<svg viewBox="0 0 260 260" aria-hidden="true" class="syn24-dial"><circle cx="130" cy="130" r="117" fill="#dadcdb" stroke="#8a9394" stroke-width="1"/><circle cx="130" cy="130" r="111" fill="#f7f6ef" stroke="#646969" stroke-width="2"/><g stroke="#353d40">'+ticks+'</g><path d="M130 23v17" stroke="#16725e" stroke-width="3"/><g class="syn24-ink" fill="#394348" text-anchor="middle"><text x="130" y="58" font-size="11">0°</text><text x="58" y="133" font-size="10">−90</text><text x="202" y="133" font-size="10">+90</text><text x="130" y="205" font-size="10">180°</text><text x="130" y="85" font-size="10" letter-spacing="1.3">PHASE A</text><text x="130" y="173" font-size="8.5" letter-spacing="1">GEN − REF</text></g><g id="syn24-hand"><path d="M127.2 126 130 37 132.8 126 133.8 143 126.2 143z" fill="#a34032" stroke="#602f28" stroke-width=".7"/></g><circle cx="130" cy="130" r="7" fill="#3d4243"/><circle cx="130" cy="130" r="3.5" fill="#aab0b0"/></svg>';
}
const tmpl=()=>`<header class="syn24-head"><div><h2 id="syn24-title" tabindex="-1">Synchroscope</h2></div><button type="button" data-syn="close" aria-label="Close synchroscope">Close</button></header>
<div class="syn24-body"><section class="syn24-face" aria-label="Phase comparison">${dial()}<div class="syn24-ledger"><div><small>PHASE A</small><strong data-read="angle"></strong></div><div><small>SLIP PERIOD</small><strong data-read="period"></strong></div></div></section>
<section class="syn24-parameters"><h3>Source settings</h3>
<label class="syn24-field">Reference frequency <select name="ref"><option value="50">50 Hz</option><option value="60">60 Hz</option></select></label>
<label class="syn24-field">Generator frequency offset <span><input type="number" name="slip" value="0.20" min="-0.5" max="0.5" step="0.01"> Hz</span></label>
<label class="syn24-field">Generator voltage <span><input type="number" name="ratio" value="100" min="0" max="130" step="1"> %</span></label>
<label class="syn24-field">Generator phase order <select name="seq"><option>ABC</option><option>ACB</option></select></label>
<label class="syn24-field">Set starting angle <span><input type="number" name="angle" value="-60" min="-180" max="180" step="1"> °</span></label>
<small class="syn24-spec" data-read="sources"></small></section></div>
<section class="syn24-compare"><h3>Phase-pair voltage differences (V RMS)</h3><div class="syn24-bars">${['A','B','C'].map((l,i)=>`<div><span>${l} ↔ ${l}</span><b data-v="${i}"></b><i><i data-bar="${i}"></i></i></div>`).join('')}</div>
<p data-read="state"></p></section><div class="syn24-transport"><button type="button" data-syn="run">Run clock</button><button type="button" data-syn="step">Step 100 ms</button><button type="button" data-syn="zero">Align phase A</button><button type="button" data-syn="reset">Reset</button><span data-read="clock"></span></div>
<details class="syn24-nb"><summary>Model limits</summary><p>The reference is 120 V RMS per phase. With slip, the differences are phasor envelopes, not long-window RMS measurements. The two sources are ideal and independent of the bench.</p></details>`;
export function attachSynchroscope24(){
 if(document.getElementById('syn24-dialog')) return;
 const el=document.createElement('dialog'); el.id='syn24-dialog'; el.className='syn24'; el.setAttribute('aria-labelledby','syn24-title'); el.innerHTML=tmpl();document.body.append(el);
 const input=n=>el.querySelector('[name="'+n+'"]'),read=n=>el.querySelector('[data-read="'+n+'"]'),button=n=>el.querySelector('[data-syn="'+n+'"]');
 const fields=Object.fromEntries(['ref','slip','ratio','seq','angle'].map(n=>[n,input(n)]));
 const out=Object.fromEntries(['angle','period','sources','state','clock'].map(n=>[n,read(n)]));
 const hand=el.querySelector('#syn24-hand'),vNodes=[...el.querySelectorAll('[data-v]')],bars=[...el.querySelectorAll('[data-bar]')];
 let options,phase=0,last=0,total=0,running=false,raf=0,lastFrame=-100,invoker=null;
 function clock(now){if(running){const delta=Math.max(0,(now-last)/1000);phase=wrapDegrees(phase+360*options.slip*delta);total+=delta;} last=now;}
 function draw(){
   const r=synchroscopeReading({...options,angle:phase});
   hand.style.display=r.phaseDefined?'':'none';hand.setAttribute('transform','rotate('+r.phase+' 130 130)');
   out.angle.textContent=r.phaseDefined?signed(r.phase)+'°':'No signal';
   out.period.textContent=r.period===null?'No slip':decimal(r.period,2)+' s';
   out.sources.textContent='Generator '+decimal(r.genHz,2)+' Hz · '+decimal(r.genV,1)+' V RMS / phase';
   out.state.textContent=!r.phaseDefined?'Generator voltage is zero. Phase is undefined.':options.sequence==='ACB'?'Opposite phase order. Matching phase A does not align B and C.':r.direction==='steady'?(Math.abs(r.phase)<0.05?'Phase A angles match. ':'Phase A offset is fixed. ')+(Math.abs(options.ratio-1)>1e-9?'Source voltages differ.':'Source voltages match.'):'Phase A '+(r.direction==='fast'?'moves clockwise.':'moves counterclockwise.');
   out.clock.textContent=(running?'Running':'Held')+' · '+decimal(total,2)+' s';
   r.magnitudes.forEach((v,i)=>{vNodes[i].textContent=decimal(v)+' V';bars[i].style.width=Math.min(100,v/280*100)+'%';});
   button('run').textContent=running?'Hold clock':'Run clock';button('step').disabled=running;
 }
 function frame(t){if(!running)return;if(t-lastFrame>=28){clock(t);draw();lastFrame=t;}raf=requestAnimationFrame(frame);}
 function hold(){if(running)clock(performance.now());running=false;cancelAnimationFrame(raf);draw();}
 function reset(){if(running)hold();phase=-60;total=0;options={gridHz:50,slip:.2,ratio:1,sequence:'ABC'};Object.entries({ref:'50',slip:'0.20',ratio:'100',seq:'ABC',angle:'-60'}).forEach(([n,v])=>fields[n].value=v);draw();}
 reset();
 for(const [n,f] of Object.entries(fields))f.addEventListener('change',()=>{
   if(f.type==='number'&&(!f.value.trim()||!f.checkValidity())){f.reportValidity();const old={slip:options.slip,ratio:options.ratio*100,angle:Math.round(phase)};f.value=old[n];return;}
   clock(performance.now());if(n==='angle')phase=Number(f.value);else if(n==='slip')options.slip=Number(f.value);else if(n==='ratio')options.ratio=Number(f.value)/100;else if(n==='ref')options.gridHz=Number(f.value);else options.sequence=f.value;draw();
 });
 button('run').onclick=()=>{if(running){hold();return;}running=true;last=performance.now();lastFrame=last;draw();raf=requestAnimationFrame(frame);};
 button('step').onclick=()=>{if(running)return;phase=wrapDegrees(phase+36*options.slip);total+=.1;draw();};
 button('zero').onclick=()=>{clock(performance.now());phase=0;fields.angle.value='0';draw();};
 button('reset').onclick=reset;button('close').onclick=()=>el.close();
 el.addEventListener('close',()=>{hold();if(invoker?.isConnected)invoker.focus();});
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&running)hold();});
 window.galvaniOpenSynchroscope=(trigger)=>{if(el.open)return;invoker=trigger||document.activeElement;el.showModal();el.querySelector('h2').focus();draw();};
 return window.galvaniOpenSynchroscope;
}
