import {solveRelayRelease} from './relay22.mjs';

const W=760, H=340, L=66, R=737, VOLT=[28,145], AMP=[185,303];
const channelNames={live:'Latest',a:'Capture A',b:'Capture B'};
const limit=(n,lo,hi)=>Math.max(lo,Math.min(n,hi));
const fmt=(n,d=2)=>Number.isFinite(n)?new Intl.NumberFormat('en-US',{maximumFractionDigits:d}).format(Math.abs(n)<.5*10**(-d)?0:n).replace(/^-/,'−'):'—';
const number=(v,unit,d=2)=>Number.isFinite(v)?fmt(v,d)+' '+unit:'—';
const roundAxis=(v,min)=>{const n=Math.max(Math.abs(v),min),base=10**Math.floor(Math.log10(n));return ([1,2,2.5,5,10].find(x=>x*base>=n)??10)*base;};
const path=(arr,x,y,key)=>arr.map((p,i)=>(i?'L':'M')+x(p.timeS*1000).toFixed(2)+' '+y(p[key]).toFixed(2)).join('');
const closest=(run,time)=>run.samples.reduce((best,s)=>Math.abs(s.timeS*1000-time)<Math.abs(best.timeS*1000-time)?s:best);
const csvNumber=n=>Number.isFinite(n)?String(n):'';
function svgGraph(traces,{post,pre,supply,expectedI,cursors,reference}){
 const points=traces.flatMap(([,x])=>x.data.samples);
 const min=points.length?Math.min(...traces.map(([,x])=>x.data.samples[0].timeS*1000)):-pre;
 const max=points.length?Math.max(...traces.map(([,x])=>x.data.samples.at(-1).timeS*1000)):post;
 const maxV=roundAxis(Math.max(...points.map(p=>p.switchVoltageV),supply||0),1);
 const maxI=roundAxis(Math.max(...points.map(p=>p.currentA*1000),expectedI||0),1);
 const x=t=>L+(t-min)/(max-min)*(R-L);
 const vy=v=>VOLT[1]-v/maxV*(VOLT[1]-VOLT[0]);
 const iy=i=>AMP[1]-(i*1000/maxI)*(AMP[1]-AMP[0]);
 let graph='<rect class="gr-plot-fill" x="'+L+'" y="'+VOLT[0]+'" width="'+(R-L)+'" height="'+(VOLT[1]-VOLT[0])+'"/><rect class="gr-plot-fill" x="'+L+'" y="'+AMP[0]+'" width="'+(R-L)+'" height="'+(AMP[1]-AMP[0])+'"/>';
 graph+='<text class="gr-svg-title" x="'+L+'" y="17">CH 1 · Switch node to DC return (V)</text><text class="gr-svg-title" x="'+L+'" y="174">CH 2 · Simulated coil current (mA)</text>';
 const ygrid=(values,project)=>values.map(v=>{
  const y=project(v);return '<path class="'+(v===0?'gr-zero':'gr-grid')+'" d="M'+L+' '+y+'H'+R+'"/><text class="gr-axis" x="'+(L-9)+'" y="'+(y+3.5)+'" text-anchor="end">'+fmt(v,2)+'</text>';
 }).join('');
 graph+=ygrid([0,maxV/4,maxV/2,maxV*3/4,maxV],vy)+ygrid([0,maxI/4,maxI/2,maxI*3/4,maxI],v=>iy(v/1000));
 const step=roundAxis((max-min)/8,.000001);
 for(let t=Math.ceil(min/step)*step;t<=max+.0001;t+=step){
  const xx=x(t);graph+='<path class="gr-grid" d="M'+xx+' '+VOLT[0]+'V'+VOLT[1]+' M'+xx+' '+AMP[0]+'V'+AMP[1]+'"/><text class="gr-axis" x="'+xx+'" y="319" text-anchor="middle">'+fmt(t,5)+'</text>';
 }
 const x0=x(0);graph+='<path class="gr-trigger" d="M'+x0+' '+VOLT[0]+'V'+VOLT[1]+' M'+x0+' '+AMP[0]+'V'+AMP[1]+'"/><text class="gr-axis" x="'+R+'" y="337" text-anchor="end">Time relative to switch opening (ms)</text>';
 if(traces.length){
  for(const [k,{data}] of traces){
   graph+='<path class="gr-trace gr-'+k+'" d="'+path(data.samples,x,vy,'switchVoltageV')+'"/><path class="gr-trace gr-'+k+'" d="'+path(data.samples,x,iy,'currentA')+'"/>';
   if(Number.isFinite(data.releaseTimeS)&&data.releaseTimeS>0&&data.releaseTimeS*1000<=max){
    const mark=x(data.releaseTimeS*1000),y=iy(data.releaseCurrentA);
    graph+='<circle class="gr-event gr-'+k+'" cx="'+mark+'" cy="'+y+'" r="4"><title>'+channelNames[k]+': electrical release threshold at '+fmt(data.releaseTimeS*1000,3)+' ms</title></circle>';
   }
  }
  if(reference)for(const [k,time] of cursors.entries()){
   const p=closest(reference.data,time),xx=x(p.timeS*1000),css=k?'gr-c2':'gr-c1';
   graph+='<path class="gr-cursor '+css+'" d="M'+xx+' '+VOLT[0]+'V'+VOLT[1]+' M'+xx+' '+AMP[0]+'V'+AMP[1]+'"/><text class="gr-cursor-label '+css+'" x="'+limit(xx+4,L+4,R-15)+'" y="'+(VOLT[0]+14)+'">'+(k+1)+'</text>';
  }
 }
 return {graph,min,max};
}

export function mountRelayWorkbench(host,options={}){
 host.classList.add('gr-workbench');host.hidden=true;
 host.innerHTML=`
 <header class="gr-heading">
   <div><h2 tabindex="-1">Relay release</h2></div>
   <button type="button" class="gr-close" data-r="close">Close</button>
 </header>
 <p data-r="message" class="gr-message" role="status" aria-live="polite"></p>
 <div class="gr-grid-layout">
   <aside class="gr-control" aria-label="Relay and trigger controls">
     <section class="gr-plate">
       <h3>Coil and switch</h3>
       <div class="gr-circuit" aria-hidden="true"><svg viewBox="0 0 168 55"><path d="M14 27V15H37c0-10 12-10 12 0 0-10 12-10 12 0 0-10 12-10 12 0 0-10 12-10 12 0h26M145 15h9v35H14V33M8 27h12m-10 6h8M28 15v22h21m19 0h26V15M49 31v12m19-12-19 6 19 6z"/><path class="gr-contact-open" d="M116 14l22-11"/><path class="gr-contact-on" d="M116 15h23"/><circle cx="114" cy="15" r="2.6"/><circle cx="142" cy="15" r="2.6"/></svg></div>
       <p data-r="electrics" class="gr-rating">—</p>
       <button type="button" data-r="switch" class="gr-switch" aria-label="Coil supply" aria-pressed="false"><span class="gr-rock" aria-hidden="true"></span><span><span class="gr-switch-label">Coil supply</span><strong data-r="switch-state">Energized</strong></span></button>
     </section>
     <div class="gr-settings">
       <label>Clamp voltage<select data-r="clamp"><option value=".7">0.7 V · flyback diode</option><option value="24">24 V · clamp</option></select></label>
       <label>Acquisition<select data-r="mode"><option value="auto">Auto (each opening)</option><option value="single">Single shot</option></select></label>
       <label>Time window<select data-r="window"><option value="auto">Automatic (8τ after opening)</option><option value="6">−1 to 6 ms</option><option value="12">−1 to 12 ms</option><option value="24">−1 to 24 ms</option></select></label>
       <div class="gr-trigger-state"><span class="gr-trigger-dot"></span><span data-r="trigger">Armed for switch opening</span></div>
       <button type="button" data-r="arm">Arm single shot</button>
       <button type="button" data-r="compare" class="gr-primary">Run both clamps</button>
     </div>
   </aside>
   <section class="gr-display" aria-label="Relay oscilloscope">
     <div class="gr-display-title"><h3>Oscilloscope</h3><span data-r="capture-state" class="gr-acq">READY</span></div>
     <figure class="gr-screen">
       <svg data-r="graph" viewBox="0 0 760 340" role="img" aria-label="Switch-node voltage and coil current versus time. Zero marks switch opening."></svg>
       <figcaption data-r="legend"></figcaption>
     </figure>
     <div class="gr-stats">
       <div><span>Time to release threshold</span><strong data-r="threshold">—</strong></div>
       <div><span>Peak reverse coil voltage</span><strong data-r="reverse">—</strong></div>
       <div><span>Peak switch voltage</span><strong data-r="stress">—</strong></div>
     </div>
     <div class="gr-captures">
       <button type="button" data-r="a">Store A</button><button type="button" data-r="b">Store B</button>
       <button type="button" data-r="clear">Clear A/B</button><button type="button" data-r="csv" class="gr-primary">Export CSV</button>
     </div>
     <details class="gr-cursors">
       <summary>Sample cursors</summary>
       <div class="gr-cursor-inputs">
         <label>Read from<select data-r="reference"><option value="live">Latest</option><option value="a">Capture A</option><option value="b">Capture B</option></select></label>
         <label>Cursor 1<input data-r="one" type="range" min="-1" max="6" value="0" step=".001"></label>
         <label>Cursor 2<input data-r="two" type="range" min="-1" max="6" value="2" step=".001"></label>
       </div>
       <table><thead><tr><th>Cursor</th><th>Time</th><th>Switch node</th><th>Coil current</th></tr></thead><tbody data-r="cursor-data"></tbody></table>
     </details>
   </section>
 </div>
 <details class="gr-note"><summary>Model limits</summary><p>Release is measured at the coil-current threshold. The model does not include mechanical contact delay or unclamped voltage spikes. The clamp comparison uses the same initial coil current for both captures.</p></details>`;
 host.classList.toggle('gr-embedded',Boolean(host.closest('dialog')&&host.closest('dialog')!==host));
 const get=r=>host.querySelector('[data-r="'+r+'"]');
 const e=Object.fromEntries([...host.querySelectorAll('[data-r]')].map(n=>[n.dataset.r,n]));
 const captures={live:null,a:null,b:null};let getter=null,actuate=options.onActuate,opener=null;
 let energized=true,armed=true,setup=null,domain={min:-1,max:6};
 const windowMs=(m=setup)=>{
  if(e.window.value!=='auto')return [1,Number(e.window.value)];
  const tau=m?.ok?1000*m.inductanceH/m.resistanceOhm:1;
  return [.35*tau,8*tau];
 };
 const cursors=()=>[Number(e.one.value),Number(e.two.value)];
 function read(){
  try {
   const m=getter?.();if(!m||m.ok===false)return {ok:false,message:m?.message||'Connect the DC supply, coil, switch and scope.'};
   return {ok:true,...m};
  }catch(error){return {ok:false,message:error instanceof Error?error.message:'Check the relay wiring and settings.'};}
 }
 function message(text,error=false){e.message.textContent=text;e.message.classList.toggle('gr-error',error);}
 function run(clamp,m){
  const {supplyV,resistanceOhm,inductanceH,releaseCurrentA=.02,initialCurrentA}=m,[pre,post]=windowMs(m);
  return {clamp,data:solveRelayRelease({supplyV,resistanceOhm,inductanceH,releaseCurrentA,initialCurrentA,clampV:clamp,sampleCount:361,pretriggerS:pre/1000,durationS:post/1000})};
 }
 function afterCapture(run){
  captures.live=run;e.reference.value='live';
  const {pretriggerS,durationS,releaseTimeS}=run.data;
  for(const slider of [e.one,e.two]){slider.min=String(-pretriggerS*1000);slider.max=String(durationS*1000);}
  e.one.value='0';e.two.value=String(Math.min(durationS,releaseTimeS>0?releaseTimeS:durationS/3)*1000);
 }
 function changed(open){actuate?.(open);}
 function toggleSwitch(){
  setup=read();if(!setup.ok){message(setup.message,true);refresh();return;}
  if(!energized){energized=true;if(e.mode.value==='auto')armed=true;changed(false);message(armed?'':'Arm the trigger before opening the switch.');refresh();return;}
  if(e.mode.value==='single'&&!armed){energized=false;changed(true);message('No capture: the trigger was not armed. Close the switch, then arm the trigger.');refresh();return;}
  try{
   const out=run(Number(e.clamp.value),setup);
   energized=false;armed=e.mode.value==='auto';afterCapture(out);changed(true);
   message('');
  }catch(error){message(error.message,true)}
  refresh();
 }
 function compare(){
  setup=read();if(!setup.ok){message(setup.message,true);refresh();return;}
  try{
   const a=run(.7,setup),b=run(24,setup);
   captures.a=a;captures.b=b;afterCapture(b);e.reference.value='b';
   energized=false;armed=e.mode.value==='auto';changed(true);
   message('');
  }catch(error){message(error.message,true)}
  refresh();
 }
 function save(name){
  if(!captures.live)return;
  captures[name]=captures.live;e.reference.value=name;refresh();message('Stored latest trace as capture '+name.toUpperCase()+'.');
 }
 function csv(){
  const traces=series();if(!traces.length)return;
  const header='capture,clamp_voltage_V,supply_V,resistance_ohm,inductance_H,release_threshold_A,time_after_open_s,coil_voltage_V,coil_current_A,clamp_current_A,switch_voltage_V,contact_closed,phase';
  const lines=[header,...traces.flatMap(([name,{clamp,data}])=>data.samples.map(p=>[name,
    ...[clamp,data.supplyV,data.resistanceOhm,data.inductanceH,data.releaseCurrentA,p.timeS,p.coilVoltageV,p.currentA,p.clampCurrentA,p.switchVoltageV].map(csvNumber),
    p.contactClosed?'true':'false',p.phase].join(',')))];
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([lines.join('\n')+'\n'],{type:'text/csv;charset=utf-8'}));a.download='galvani-relay-release.csv';
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
 }
 function series(){
  const stored=['a','b'].filter(k=>captures[k]).map(k=>[k,captures[k]]);
  return captures.live&&!stored.some(([,v])=>v===captures.live)?[['live',captures.live],...stored]:stored;
 }
 function refreshPlot(){
  const traces=series(),ref=captures[e.reference.value]??captures.live,run=ref?.data;
  const expected=setup?.ok?(setup.initialCurrentA??setup.supplyV/setup.resistanceOhm)*1000:0;
  const [pre,post]=windowMs();
  const g=svgGraph(traces,{pre,post,supply:setup?.supplyV,expectedI:expected,cursors:cursors(),reference:e.one.disabled||!e.one.closest('details').open?null:ref});
  domain=g;e.graph.innerHTML=g.graph;
  for(const slider of [e.one,e.two]){slider.min=String(g.min);slider.max=String(g.max);slider.step=String(Math.min(.001,(g.max-g.min)/5000));}
  e.legend.replaceChildren(...traces.map(([name,{clamp,data}])=>{
   const item=document.createElement('span');item.className='gr-key gr-'+name;
   item.textContent=channelNames[name]+' · '+fmt(clamp)+' V clamp'+(data.releaseTimeS===0?' · below threshold at opening':Number.isFinite(data.releaseTimeS)?' · '+fmt(data.releaseTimeS*1000,5)+' ms':' · no threshold crossing');
   return item;
  }));
  if(!traces.length)e.legend.textContent=setup?.ok&&energized?'Switch node: 0 V. Coil current: '+number(expected,'mA',3)+'. Open the coil switch to capture.':'Close the coil switch to energize it, then open it to capture.';
  e.threshold.textContent=run?(run.releaseTimeS===0?'Below at opening':number(Number.isFinite(run.releaseTimeS)?run.releaseTimeS*1000:null,'ms',5)):'—';
  e.reverse.textContent=run?number(run.peakCoilVoltageV,'V',3):'—';
  e.stress.textContent=run?number(run.peakSwitchVoltageV,'V',3):'—';
  if(run){
   const [a,b]=cursors().map(t=>closest(run,t));
   const row=(label,t,v,i)=>'<tr><th scope="row">'+label+'</th><td>'+number(t,'ms',5)+'</td><td>'+number(v,'V',3)+'</td><td>'+number(i,'mA',3)+'</td></tr>';
   e['cursor-data'].innerHTML=row('1',a.timeS*1000,a.switchVoltageV,a.currentA*1000)+row('2',b.timeS*1000,b.switchVoltageV,b.currentA*1000)+row('Δ 2−1',(b.timeS-a.timeS)*1000,b.switchVoltageV-a.switchVoltageV,(b.currentA-a.currentA)*1000);
  }else e['cursor-data'].textContent='';
 }
 function refresh(){
  e.electrics.textContent=setup?.ok?[number(setup.supplyV,'V'),number(setup.resistanceOhm,'Ω'),number(setup.inductanceH*1000,'mH')].join('  /  '):'Circuit incomplete';
  e.switch.setAttribute('aria-pressed',String(energized));e['switch-state'].textContent=energized?'Open coil switch':'Re-energize coil';
  e.trigger.textContent=e.mode.value==='auto'?'Capture each opening':armed?'Armed for switch opening':'Trigger not armed';
  e['capture-state'].textContent=captures.live?'CAPTURED':setup?.ok?'READY':'CHECK WIRING';
  e.arm.disabled=e.mode.value!=='single'||armed;e.compare.disabled=!setup?.ok;
  e.a.disabled=!captures.live;e.b.disabled=!captures.live;e.clear.disabled=!captures.a&&!captures.b;e.csv.disabled=!captures.live;
  e.one.disabled=e.two.disabled=!captures.live;
  for(const opt of e.reference.options)opt.disabled=!captures[opt.value];
  e.reference.disabled=!captures.live;refreshPlot();
 }
 function close(){
  if(host.hidden)return;
  host.hidden=true;
  if(host instanceof HTMLDialogElement&&host.open)host.close();
  if(opener?.isConnected&&!host.closest('dialog'))opener.focus({preventScroll:true});options.onClose?.();
 }
 function open(context={}){
  opener=host.contains(document.activeElement)?opener:document.activeElement;
  getter=context.getSetup??options.getSetup;actuate=context.onActuate??options.onActuate;
  setup=read();energized=(context.energized??setup.energized)!==false;if(e.mode.value==='auto')armed=true;
  host.hidden=false;
  if(host instanceof HTMLDialogElement&&!host.open)host.showModal();
  message(setup.ok?'':setup.message,!setup.ok);
  refresh();const title=host.querySelector('h2'),parent=host.closest('dialog');
  (host.classList.contains('gr-embedded')?parent.querySelector('h2'):title).focus({preventScroll:true});
 }
 const picker=e.one.closest('details');
 for(const [name,fn] of Object.entries({close,switch:toggleSwitch,compare,a:()=>save('a'),b:()=>save('b'),clear:()=>{captures.a=captures.b=null;e.reference.value='live';refresh();message('Cleared captures A and B. Kept the latest capture.');},csv,arm:()=>{armed=true;refresh();message('');}}))get(name).addEventListener('click',fn);
 e.mode.addEventListener('change',()=>{armed=e.mode.value==='auto';refresh();message(!armed?'Arm the trigger before opening the coil switch.':'');});
 e.window.addEventListener('change',refresh);e.reference.addEventListener('change',refreshPlot);
 for(const slider of [e.one,e.two])slider.addEventListener('input',refreshPlot);
 picker.addEventListener('toggle',refreshPlot);
 e.graph.addEventListener('click',ev=>{
  if(!captures.live)return;
  const m=e.graph.getScreenCTM();if(!m)return;
  const x=new DOMPoint(ev.clientX,ev.clientY).matrixTransform(m.inverse()).x;
  if(x<L||x>R)return;
  const t=domain.min+(domain.max-domain.min)*(x-L)/(R-L);
  const slider=Math.abs(t-Number(e.one.value))<=Math.abs(t-Number(e.two.value))?e.one:e.two;
  picker.open=true;slider.value=String(t);refreshPlot();
 });
 host.addEventListener('cancel',ev=>{ev.preventDefault();close();});
 host.addEventListener('keydown',ev=>{
  if(ev.key==='Escape'){ev.preventDefault();ev.stopPropagation();close();}
 });
 return {open,close,
  resetCaptures(){armed=e.mode.value==='auto';captures.live=captures.a=captures.b=null;e.reference.value='live';if(!host.hidden){setup=read();refresh();}},
  updateSetup(){if(!host.hidden){setup=read();refresh();}},destroy(){close();host.replaceChildren();}};
}
