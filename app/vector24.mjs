// Instruments read the SAME decorated solver result as the board. No second simulation.
const palette=['#7ce1d4','#ffc77d','#a8c3ff','#e2acec','#ecaaa6','#b1d893'];
const esc=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=(v,n=4)=>Number.isFinite(v)?String(Number(v.toPrecision(n))).replace(/^-/,'−'):'—';
const SI=(v,u)=>{const a=Math.abs(v),[f,p]=a===0||a>=1?[1,'']:a>=1e-3?[1e3,'m']:a>=1e-6?[1e6,'µ']:[1e9,'n'];return num(v*f)+' '+p+u;};
const angle=x=>((x+540)%360)-180;
const valid=r=>r?.status==='ok'&&Number.isFinite(r.value);
export function collectVectors(state,result,unit){
 if(!state.power||state.mode!=='ac')return [];
 const vectors=[];
 for(const part of state.components){const r=result?.readings?.[part.id];if(!r)continue;
  const entries=part.type==='scope'?Object.entries(r.channels??{}).map(([k,m])=>[part.id+' '+k,m]):['voltmeter','ammeter'].includes(part.type)?[[part.id,r]]:[];
  for(const [label,m] of entries)if(valid(m)&&m.rms&&m.unit===unit&&(m.value===0||Number.isFinite(m.phase)))vectors.push({label,rms:m.value,phase:m.value===0?null:m.phase});
 }return vectors;
}
export function scopeAt(m,t,f){if(!valid(m))return null;if(!m.rms)return m.value;if(m.value===0)return 0;if(!Number.isFinite(m.phase))return null;return Math.SQRT2*m.value*Math.cos(2*Math.PI*f*t+m.phase*Math.PI/180);}
const nice=n=>{if(!(n>0))return 1;const pow=10**Math.floor(Math.log10(n)),f=n/pow;return (f<=1?1:f<=2?2:f<=5?5:10)*pow};
const svg=(w,h,inside,label)=>'<svg class="v24-screen" viewBox="0 0 '+w+' '+h+'" role="img" aria-label="'+esc(label)+'"><title>'+esc(label)+'</title>'+inside+'</svg>';
const line=(x1,y1,x2,y2,cls)=>'<line x1="'+x1+'" y1="'+y1+'" x2="'+x2+'" y2="'+y2+'" class="'+cls+'"/>';
const tx=(x,y,t,cls='',anchor='start')=>'<text x="'+x+'" y="'+y+'" text-anchor="'+anchor+'" class="'+cls+'">'+esc(t)+'</text>';
function scopePlot(rows,duration,frequency,frac){
 const ox=75,oy=30,w=600,h=246,zero=oy+h/2;
 const amp=nice(Math.max(0,...rows.map(({r})=>Math.abs(r.value)*(r.rms?Math.SQRT2:1)))/3)*3;
 const y=v=>zero-v/amp*(h/2);let q='';
 for(let i=0;i<=10;i++)q+=line(ox+w*i/10,oy,ox+w*i/10,oy+h,'v-grid');
 for(let i=0;i<=6;i++){const yy=oy+h*i/6;q+=line(ox,yy,ox+w,yy,i===3?'v-axis':'v-grid');if(i===0||i===3||i===6)q+=tx(ox-8,yy+4,SI(amp*(3-i)/3,'V'),'','end');}
 for(const [k,{r,color}] of rows.entries()){
  let d='';for(let i=0;i<=360;i++)d+=(i?'L':'M')+(ox+w*i/360).toFixed(2)+' '+y(scopeAt(r,i*duration/360,frequency)).toFixed(2);
  q+='<path d="'+d+'" fill="none" stroke="'+color+'" stroke-width="2.3"'+(k?' stroke-dasharray="7 2"':'')+'/>';
 }
 const cx=ox+w*frac;q+=line(cx,oy,cx,oy+h,'v-cursor');q+=tx(ox,oy+h+23,'0 s')+tx(ox+w,oy+h+23,SI(duration,'s'),'','end');
 return svg(705,312,q,'Oscilloscope: voltage over time');
}
function polarPlot(vectors,phaseRef,unit){
 const ox=221,oy=153,radius=127,full=nice(Math.max(0,...vectors.map(v=>v.rms)));
 let a='';for(let i=1;i<=4;i++)a+='<circle cx="'+ox+'" cy="'+oy+'" r="'+radius*i/4+'" class="v-ring"/>';
 for(let i=0;i<12;i++){const t=2*Math.PI*i/12;a+=line(ox,oy,ox+radius*Math.cos(t),oy-radius*Math.sin(t),i%3?'v-grid':'v-axis');}
 a+=tx(ox+radius+8,oy+4,'0°')+tx(ox,oy-radius-9,'+90°','','middle')+tx(ox-radius-8,oy+4,'±180°','','end')+tx(ox,oy+radius+16,'−90°','','middle');
 for(const [i,v] of vectors.entries()){if(v.rms===0)continue;const rad=(v.phase-phaseRef)*Math.PI/180,dx=Math.cos(rad),dy=-Math.sin(rad),x=ox+radius*v.rms/full*dx,y=oy+radius*v.rms/full*dy,c=palette[i%palette.length],size=Math.min(8,Math.max(1,radius*v.rms/full*.25));
  a+='<path d="M'+ox+' '+oy+' L'+x+' '+y+'" fill="none" stroke="'+c+'" stroke-width="2.5"/><path d="M'+x+' '+y+' l'+(-size*dx-3*dy)+' '+(-size*dy+3*dx)+' l'+(6*dy)+' '+(-6*dx)+' z" fill="'+c+'"/>';
 }a+=tx(9,309,'Outer ring '+SI(full,unit)+' RMS');return svg(450,322,a,'Phasor diagram with a shared linear RMS scale');
}
function options(list,value){return list.map(([v,t])=>'<option value="'+esc(v)+'"'+(v===value?' selected':'')+'>'+esc(t)+'</option>').join('')}
function field(name,title,list,value){return '<label>'+esc(title)+'<select data-vector="'+name+'">'+options(list,value)+'</select></label>'}
export function openVector24(mode,{getState,getResult,anchor}){
 const s=getState(),r=getResult(),ac=s.mode==='ac',phaseMode=mode==='phasor',title=phaseMode?'Phasor analyzer':'Oscilloscope';
 let scope=s.components.find(c=>c.type==='scope')?.id??'',unit='V',ref='',cycles='2',frac=.25;
 const d=document.createElement('dialog');d.className='v24-dialog';d.id=phaseMode?'g24-phasor-dialog':'g24-scope-dialog';d.setAttribute('aria-labelledby','v24-name');document.body.append(d);
 d.innerHTML='<header><div><h2 id="v24-name">'+title+'</h2></div><button type="button" aria-label="Close '+title.toLowerCase()+'">Close</button></header><div class="v24-content"><div class="v24-controls"></div><div class="v24-plot"></div><div class="v24-cursor-box"></div><div class="v24-values" aria-live="polite"></div><details class="v24-method"><summary>Plot notes</summary><p></p></details></div>';
 const $=q=>d.querySelector(q),controls=$('.v24-controls'),plot=$('.v24-plot'),cursor=$('.v24-cursor-box'),values=$('.v24-values'),method=$('.v24-method'),notes=method.querySelector('p');
 const close=()=>d.close();$('header button').addEventListener('click',close);d.addEventListener('close',()=>{d.remove();anchor?.focus({preventScroll:true})},{once:true});
 function showEmpty(msg){plot.innerHTML='';cursor.hidden=true;method.hidden=true;values.textContent=msg;}
 function render(){
  method.hidden=false;
  if(phaseMode){
   const vec=collectVectors(s,r,unit);if(!vec.some(v=>v.label===ref&&v.phase!==null))ref='';
   controls.innerHTML=field('unit','Quantity',[['V','Voltage'],['A','Current']],unit)+field('reference','Phase reference',[['','Source time origin'],...vec.filter(v=>v.phase!==null).map(v=>[v.label,v.label])],ref);
   cursor.hidden=true;notes.textContent='Radius is linear in RMS magnitude. Angles use the selected reference; a zero magnitude has no phase.';
   if(!s.power||!ac||!vec.length){showEmpty(!s.power?'Turn on bench power to view phasors.':!ac?'Select AC to view phasors.':(unit==='V'?'No voltage readings. Connect a voltmeter or scope across two points in the powered circuit.':'No current readings. Put an ammeter in series in the powered circuit.'));return;}
   const phaseRef=vec.find(v=>v.label===ref)?.phase??0;plot.innerHTML=polarPlot(vec,phaseRef,unit);
   values.innerHTML=vec.map((v,i)=>'<div><i style="background:'+palette[i%palette.length]+'"></i><strong>'+esc(v.label)+'</strong><span>'+esc(SI(v.rms,unit))+' RMS</span><span>'+esc(v.phase===null?'No phase':num(angle(v.phase-phaseRef))+'°')+'</span></div>').join('');
  }else{
   const scopes=s.components.filter(c=>c.type==='scope');controls.innerHTML=field('scope','Scope',scopes.length?scopes.map(p=>[p.id,p.id]):[['','No scope']],scope)+(ac?field('cycles','Time window',[['1','1 cycle'],['2','2 cycles'],['4','4 cycles']],cycles):'');
   const chans=r?.readings?.[scope]?.channels??{},rows=Object.entries(chans).map(([label,r],i)=>({label,r,color:palette[i]})).filter(q=>valid(q.r)&&(!q.r.rms||q.r.value===0||Number.isFinite(q.r.phase)));
   notes.textContent=ac?'The trace reconstructs instantaneous voltage from steady-state RMS and phase. Channel B is dashed when both channels are shown. For startup, use Step response.':'This trace shows steady DC. For startup, use Step response.';
   if(!s.power||!rows.length){showEmpty(!s.power?'Turn on bench power to read the scope.':!scopes.length?'Fit an oscilloscope and patch A+ and A− across the points you want to measure.':'No channel reading. Patch both jacks of at least one scope channel into the powered circuit.');return;}
   const duration=ac?Number(cycles)/s.frequency:.01;
   const paint=()=>{plot.innerHTML=scopePlot(rows,duration,s.frequency,frac);cursor.querySelector('output').textContent=SI(duration*frac,'s');values.innerHTML=rows.map(q=>'<div><i style="background:'+q.color+'"></i><strong>'+esc(scope+' '+q.label)+'</strong><span>'+esc(SI(q.r.value,'V'))+(ac?' RMS':' DC')+'</span><span>Cursor '+esc(SI(scopeAt(q.r,duration*frac,s.frequency),'V'))+'</span></div>').join('');};
   cursor.hidden=false;cursor.innerHTML='<label>Time cursor <input type="range" min="0" max="1000" step="1" value="'+Math.round(frac*1000)+'"><output></output></label>';cursor.querySelector('input').addEventListener('input',e=>{frac=Number(e.target.value)/1000;paint()});paint();
  }
 }
 controls.addEventListener('change',e=>{const k=e.target.dataset.vector;if(k==='scope')scope=e.target.value;else if(k==='unit')unit=e.target.value;else if(k==='reference')ref=e.target.value;else if(k==='cycles')cycles=e.target.value;render();controls.querySelector('[data-vector="'+k+'"]')?.focus()});
 render();d.showModal();$('header button').focus({preventScroll:true});
}
