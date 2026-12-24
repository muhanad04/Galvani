import {BAYS,FRAME,bayAt,fitsBay} from './rack24.mjs';
import {CATALOG} from './catalog.mjs';
import {threePhaseControl} from './motor22-board.mjs';

const NS = 'http://www.w3.org/2000/svg';
const COLORS = ['#1167a4','#b44e32','#45725b','#6b5885','#976a13','#19797e'];
// Jacket color belongs to the physical lead, never its position in the array.
const jacket=(wire,i)=>{const id=String(wire.id??i),m=/^W(\d+)$/.exec(id);let n=m?Number(m[1])-1:0;if(!m)for(const c of id)n=(Math.imul(31,n)+c.charCodeAt(0))>>>0;return COLORS[(n>>>0)%COLORS.length];};
const SERIES = {'dc-source':'PS','ac-source':'FG',resistor:'R',capacitor:'C',inductor:'L',ground:'GND',switch:'SW',voltmeter:'VM',ammeter:'AM',scope:'OSC'};
const NAMES = {'dc-source':'DC supply','ac-source':'AC source',resistor:'Resistive load',capacitor:'Capacitive load',inductor:'Inductive load',ground:'Reference',switch:'Contact switch',voltmeter:'Voltmeter',ammeter:'Ammeter',scope:'Oscilloscope'};
const BASES = {'dc-source':'V','ac-source':'V',resistor:'Ω',capacitor:'F',inductor:'H'};
const PARAMS = {'dc-source':['voltage','volts','V','value','v'],'ac-source':['voltage','rms','amplitude','V','value','v'],resistor:['resistance','ohms','R','value','r'],capacitor:['capacitance','farads','C','value','c'],inductor:['inductance','henries','H','value','l']};
const range=(v,l,h)=>Math.max(l,Math.min(h,v));
const esc=t=>String(t??'').replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[c]));
const f=(n,d=1)=>Number.isFinite(n)?Number(n.toFixed(d)).toString():'—';
const readable=(n,u)=>{if(!Number.isFinite(n))return '—';const a=Math.abs(n), [s,p] = a>=1e6?[1e6,'M']:a>=1e3?[1e3,'k']:a===0||a>=1?[1,'']:a>=1e-3?[1e-3,'m']:a>=1e-6?[1e-6,'µ']:[1e-9,'n'];return f(n/s,3)+' '+p+u};
const parts=(c)=>{const info=CATALOG[c.type]||{};return {info,w:BAYS[c.slot]?.w||Number(info.width)||180,h:BAYS[c.slot]?.h||Number(info.height)||150,pins:(info.pins||[]).map(p=>typeof p==='string'?{id:p,label:p}:p)};};
function geom(c){const {w,h,pins}=parts(c);const a=((+c.rotation||0)%360+360)%360;return {w,h,pins,a};}
function jacks(c){const {w,h,pins}=geom(c);return pins.map((p,i)=>({id:p.id,label:p.label||p.id,x:pins.length===1?w/2:Math.round(24+i*(w-48)/(pins.length-1)),y:h-20}));}
const getParam=(c)=>{const params=c.params||{};return (PARAMS[c.type]||[]).map(key=>params[key]).find(n=>typeof n==='number')};
function meterReading(r,type){
 if(typeof r==='number')return r;
 if(!r||r.valid===false)return null;
 const keys=type==='ammeter'?['current','currentA','amps','ampere','i','magnitude','value']:['voltage','voltageV','volts','v','rms','magnitude','value'];
 for(const k of keys){if(Number.isFinite(r[k]))return r[k];if(r[k]&&Number.isFinite(r[k].magnitude))return r[k].magnitude;if(r[k]&&Number.isFinite(r[k].re)&&Number.isFinite(r[k].im))return Math.hypot(r[k].re,r[k].im)}
 return null;
}
const glyphs={
 resistor:'<path d="M5 23h17l4-9 7 18 7-18 7 18 7-18 7 18 4-9h14"/>',
 capacitor:'<path d="M5 23h29m0-14v28m12-28v28m0-14h33"/>',
 inductor:'<path d="M5 25h11c0-19 14-19 14 0 0-19 14-19 14 0 0-19 14-19 14 0 0-19 14-19 14 0h7"/>',
 ground:'<path d="M42 5v16M24 21h36M30 27h24M36 33h12"/>',
 switch:'<path d="M5 29h15m9-3 30-16m7 19h13"/><circle cx="25" cy="29" r="4"/><circle cx="62" cy="29" r="4"/>',
 'dc-source':'<path d="M8 21h68m-68 8h13m8 0h12m8 0h12m8 0h7"/>',
 'ac-source':'<path d="M5 24c8-19 15-19 23 0s15 19 23 0 15-19 23 0"/>',
};
function symbol(type,closed=false){const path=type==='switch'&&closed?'<path d="M5 29h15m10 0h28m9 0h12"/><circle cx="25" cy="29" r="4"/><circle cx="62" cy="29" r="4"/>':glyphs[type];return '<svg class="gb-symbol" aria-hidden="true" viewBox="0 0 84 44">'+(path||'')+'</svg>';}
// Real panels mark the electrical path next to the hardware. These are original
// single-section faceplates, not replicas or representations of unmodelled ports.
function partPrint(type,val,unit){
 const paths={resistor:'M6 28H35V22H75V34H35V28M75 28H104',capacitor:'M6 28H50M50 17V39M60 17V39M60 28H104',inductor:'M6 28H29C29 13 42 13 42 28C42 13 55 13 55 28C55 13 68 13 68 28C68 13 81 13 81 28H104'};
 return '<div class="gb-print"><svg aria-hidden="true" viewBox="0 0 110 46" preserveAspectRatio="none"><path d="M6 41V28M104 41V28 '+paths[type]+'"/></svg><strong>'+esc(readable(val,unit))+'</strong></div>';
}
function rocker(id,key,value,label,caption){
 return '<button type="button" class="gb-rocker" data-field="'+key+'" aria-label="'+esc(id+' '+label)+'" aria-pressed="'+value+'" title="'+esc(label+' · '+(value?'closed':'open'))+'"><span class="gb-toggle" aria-hidden="true"></span><span class="gb-toggle-title">'+esc(caption)+'</span></button>';
}
function scopeFace(r,power,mode){
 const use=['A','B'].map(k=>[k,r?.channels?.[k]]).filter(([,v])=>power&&v?.status==='ok'&&Number.isFinite(v.value)&&(!v.rms||v.value===0||Number.isFinite(v.phase)));
 const peak=v=>v.rms?Math.SQRT2*v.value:v.value;
 const full=Math.max(1e-15,...use.map(([,v])=>Math.abs(peak(v))));let lines='';
 for(const [k,q] of use){let d='';for(let i=0;i<=96;i++){const y=(mode==='ac'&&q.rms)?peak(q)*Math.cos(4*Math.PI*i/96+(q.phase??0)*Math.PI/180):q.value;d+=(i?'L':'M')+f(4+i*108/96,2)+' '+f(21-15*y/full,2);}
 lines+='<path class="trace-'+k+'" d="'+d+'"/>';}
 return '<div class="gb-scope"><svg viewBox="0 0 116 42" preserveAspectRatio="none" aria-hidden="true">'+lines+'</svg><small>'+(!power?'OFF':use.length?use.map(([k])=>k).join(' / '):r?.status==='error'?'ERROR':'NO INPUT')+'</small></div>';
}
function wattFace(r,power,mode){
 const valid=power&&r?.status==='ok'&&Number.isFinite(r.value);
 const [value,unit]=valid?readable(r.value,'W').split(' '):['—','W'];
 const status=!power?'OFF':!valid?(r?.status==='error'?'ERROR':'OPEN'):mode==='ac'?'AC · ACTIVE POWER':'DC POWER';
 return '<div class="gb-watt">'+
  '<div class="gb-dmm"><span class="gb-lcd-mode">'+status+'</span><span class="gb-digits">'+esc(value)+'</span><span class="gb-unit">'+esc(unit)+'</span></div>'+
  '<div class="gb-watt-pairs" aria-hidden="true"><span>CURRENT · SERIES</span><span>VOLTAGE · PARALLEL</span><svg viewBox="0 0 218 6" preserveAspectRatio="none"><path d="M9 5V1H76V5M142 5V1H209V5"/></svg></div></div>';
}
const phaseMark='<svg viewBox="0 0 50 34" aria-hidden="true" focusable="false"><path class="gb-3p-axis" d="M4 7v20h42"/><path d="M7 16c5-12 8-12 13 0s7 12 12 0 8-12 13 0"/><path d="M7 24c5 2 8-14 13-15s7 14 12 15 8-14 13-15"/><path d="M7 8c5-2 8 14 13 15s7-14 12-15 8 14 13 15"/></svg>';
function phaseSupplyFace(c,s){
 const {voltage,reverseSequence,frequency,dedicated}=threePhaseControl(s,c);
 const sequence=reverseSequence?'ACB':'ABC';
 const state=s.mode!=='ac'?'dc-inactive':s.power?'ac-enabled':'power-off';
 const status=state==='dc-inactive'?'INACTIVE IN DC':state==='ac-enabled'?'AC ENABLED':'POWER OFF';
 const setting=readable(voltage,'V');
 return '<div class="gb-3p-face" data-supply-state="'+state+'" role="group" aria-label="Three-phase supply settings">'+
  '<div class="gb-3p-mark" aria-hidden="true">'+phaseMark+'<span>3 PHASE</span></div>'+
  '<div class="gb-3p-controls"><div class="gb-3p-screen"><span title="Line-to-line RMS voltage setpoint">L-L RMS SETPOINT</span>'+
  '<strong class="gb-3p-voltage">'+esc(setting)+'</strong></div>'+
  '<div class="gb-3p-status"><span class="gb-led'+(state==='ac-enabled'?' is-on':'')+'" aria-hidden="true"></span><span>'+status+'</span></div>'+
  '<div class="gb-3p-trim"><span class="gb-3p-sequence" title="Phase sequence">'+sequence+'</span><span>'+esc(readable(frequency,'Hz'))+'</span>'+
  (dedicated?'<span class="gb-3p-specialist" title="Set voltage and frequency in Motor bench">MOTOR BENCH</span>':'')+'</div></div></div>';
}
// Winding symbol with the polarity dots over H1 and X1, above the sockets they mark.
function transformerFace(c){
 const coil=(x,dir)=>'<path d="M'+x+' 8'+Array.from({length:4},()=>'c'+dir*9+' 0 '+dir*9+' 9 0 9').join('')+'"/>';
 const ratio=c.params?.ratio??2,text=ratio>=1?f(ratio,3)+' : 1':'1 : '+f(1/ratio,3);
 return '<div class="gb-xfmr"><span>PRIMARY</span><svg aria-hidden="true" viewBox="0 0 96 52">'+
  '<path d="M8 8H34M8 44H34M62 8H88M62 44H88M46 6V46M50 6V46"/>'+coil(34,1)+coil(62,-1)+
  '<circle cx="28" cy="14" r="2.4"/><circle cx="68" cy="14" r="2.4"/></svg><span>SECONDARY</span>'+
  '<strong>'+esc(text)+'</strong></div>';
}
function body(c,r,s){
 const {power,mode}=s;
 const type=c.type,val=getParam(c), tag=s=>'<span class="gb-spec">'+esc(s)+'</span>';
 if(type==='voltmeter'||type==='ammeter'){
  const unit=type==='ammeter'?'A':'V',v=meterReading(r,type),valid=power&&v!=null, over=power&&r?.status==='overrange', formatted=over?['OL',unit]:valid?readable(v,unit).split(' '):['—',unit];
  return '<div class="gb-dmm"><span class="gb-lcd-mode">'+(!power?'OFF':over?'OVER RANGE':!valid?(r?.status==='error'?'ERROR':'OPEN'):mode==='ac'?'AC RMS':'DC')+'</span><span class="gb-digits">'+esc(formatted[0])+'</span><span class="gb-unit">'+esc(formatted[1])+'</span></div>';
 }
 if(type==='scope')return scopeFace(r,power,mode);
 if(type==='wattmeter')return wattFace(r,power,mode);
 if(type==='dc-source'||type==='ac-source'){
  const ac=type==='ac-source',active=power&&(ac?mode==='ac':mode==='dc');
  return '<div class="gb-supply"><div class="gb-output-mark" aria-hidden="true">'+symbol(type)+'<span class="gb-led '+(active?'is-on':'')+'"></span><small>OUTPUT</small></div><div class="gb-readset">'+tag(ac?'RMS SETPOINT':'DC SETPOINT')+'<strong>'+esc(readable(val,'V'))+'</strong></div></div>';
 }
 if(type==='ground')return '<div class="gb-passive gb-ground">'+symbol(type)+tag('0 V REF')+'</div>';
 if(type==='three-phase-source')return phaseSupplyFace(c,s);
 if(type==='transformer')return transformerFace(c);
 if(type==='induction-motor')return '<div class="gb-machine-face gb-motor-face"><svg aria-hidden="true" viewBox="0 0 154 49"><path d="M13 12h13v28H13zM26 10h89v31H26zM115 15h12v21h-12zm12 7h20v7h-20M30 44h89v4H30zm20-30v23m9-23v23m9-23v23m9-23v23m9-23v23m9-23v23m9-23v23M13 19H5m8 6H5m8 6H5"/></svg><small>SQUIRREL CAGE · ABC</small></div>';
 if(type==='relay-coil')return '<div class="gb-relay-face"><div class="gb-relay-coil"><i></i><svg viewBox="0 0 84 36" aria-hidden="true"><path d="M5 30V18H20V7H64V18H79V30M20 18v10h44V18M24 24L60 11"/></svg><i></i></div><small>'+esc(readable(c.params?.resistance,'Ω'))+' · '+esc(readable(c.params?.inductance,'H'))+'</small></div>';
 if(type==='switch'){const closed=Boolean(c.params?.closed??c.params?.on);return '<div class="gb-switch-face">'+symbol(type,closed)+rocker(c.id,'closed',closed,'Toggle contact',closed?'CLOSED':'OPEN')+'</div>';}
 if(type==='load-bank'){
  // The bus bars, three IEC resistors and three contact symbols describe the
  // exact circuit in the solver. An open rocker is an open contact, not a short.
  const bankPaths=[21,77,133].map((x,i)=>{const on=!!c.params?.['s'+(i+1)];return '<path d="M'+x+' 6v9m-3 0h6v12h-6zM'+x+' 27v7m0 12v13"/><circle cx="'+x+'" cy="35" r="1.3"/><circle cx="'+x+'" cy="45" r="1.3"/><path d="M'+x+' 44l'+(on?'0 -8':'5 -8')+'"/>';}).join('');
  const diagram='<svg class="gb-bank-print" aria-hidden="true" viewBox="0 0 168 66" preserveAspectRatio="none"><path d="M3 11V6H147M21 59H165V65"/>'+bankPaths+'</svg>';
  return '<div class="gb-bank">'+diagram+['4.4 kΩ','2.2 kΩ','1.1 kΩ'].map((label,i)=>rocker(c.id,'s'+(i+1),!!c.params?.['s'+(i+1)],'Switch '+label+' branch',label)).join('')+'</div>';
 }
 if(['resistor','capacitor','inductor'].includes(type))return partPrint(type,val,BASES[type]);
 return '';
}
function wirePath(a,b){const dx=Math.abs(b.x-a.x),dy=Math.abs(b.y-a.y),s=range(23+dx*.21+dy*.13,28,118);return 'M '+a.x+' '+a.y+' C '+a.x+' '+(a.y+s)+' '+b.x+' '+(b.y+s)+' '+b.x+' '+b.y;}
function node(tag,cls,parent){const e=document.createElement(tag);if(cls)e.className=cls;parent?.append(e);return e;}
function svg(tag,props){const e=document.createElementNS(NS,tag);for(const [k,v]of Object.entries(props))e.setAttribute(k,v);return e;}
function btn(label,s,action){const e=node('button','gb-tool');e.type='button';e.title=label;e.setAttribute('aria-label',label);e.textContent=s;e.addEventListener('click',action);return e;}
export function mountBoard(host,actions={}){
 host.classList.add('gb-host');
 const shell=node('div','gb-wrap',host),tools=node('div','gb-tools',shell),scroll=node('div','gb-scroll',shell),spacer=node('div','gb-spacer',scroll),paper=node('div','gb-paper',spacer);
 scroll.tabIndex=0;
 const keys=node('span','gs-sr',shell);keys.id=host.id+'-keys';
 keys.textContent='Drag empty space to pan. Ctrl and scroll to zoom. Use the arrow keys on a module handle to move it.';
 scroll.setAttribute('role','group');scroll.setAttribute('aria-label','Patchboard');scroll.setAttribute('aria-describedby',keys.id);
 const grid=node('div','gb-corner-marks',paper);grid.setAttribute('aria-hidden','true');
 const chassis=node('div','g24-chassis',paper);
 Object.assign(chassis.style,{position:'absolute',left:FRAME.x+'px',top:FRAME.y+'px',width:FRAME.w+'px',height:FRAME.h+'px'});
 chassis.setAttribute('role','group');chassis.setAttribute('aria-label','Equipment rack, three columns by three rows');
 const bays=BAYS.map(b=>{
  const slot=node('button','g24-bay',chassis);slot.type='button';slot.dataset.slot=b.code;
  Object.assign(slot.style,{position:'absolute',left:b.left+'px',top:b.top+'px',width:b.bw+'px',height:b.bh+'px'});
  node('span','g24-bay-code',slot).textContent=b.code;
  node('span','g24-bay-action',slot).textContent='Install module';
  slot.addEventListener('click',e=>{e.stopPropagation();if(pan?.moved)return;
   if(v.pendingPin){actions.cancel?.();return}
   if(v.placeType)actions.addSlot?.(v.placeType,b.i);
   else actions.pick?.(b.i,slot);
  });return slot;
 });
 const leads=svg('svg',{'class':'gb-leads','aria-label':'Patch leads',role:'group'});paper.append(leads);
 const modules=node('div','gb-modules',paper);
 const front=svg('svg',{'class':'gb-cable-surface','aria-hidden':'true',focusable:'false'});paper.append(front);
 const message=node('div','gb-message',shell);message.setAttribute('role','status');message.hidden=true;
 tools.setAttribute('role','group');tools.setAttribute('aria-label','Board view');
 let forceOverview=false,level=1,auto=true,displayW=1400,displayH=900;
 let s={components:[],wires:[]},v={},cache=new Map(),ptr=null,temp=null,lastUserPoint=null,pan=null,suppressPanClick=false;
 let wireMap=new Map(),lastHint='',originInit=false,focusMode=false,ghost=null,dragFrame=0,dropSlot=null;
 const focus=btn('Focus leads','Focus leads',()=>{
  focusMode=!focusMode;
  focus.setAttribute('aria-pressed',String(focusMode));
  drawLeads();status();
 });
 focus.classList.add('gb-focus-toggle');
 focus.title='Dim unrelated leads';
 focus.setAttribute('aria-pressed','false');
 const zoomOut=btn('Zoom out','−',()=>zoom(level/1.18)),zoomText=node('span','gb-zoom-label'),zoomIn=btn('Zoom in','+',()=>zoom(level*1.18)),fit=btn('Fit modules in view','',()=>{auto=true;forceOverview=true;layout(true);});
 fit.innerHTML='<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M2 6V2h4m4 0h4v4m0 4v4h-4m-4 0H2v-4"/></svg>';tools.append(focus,zoomOut,zoomText,zoomIn,fit);
 function centroids(){return s.components.map(c=>({...c,...parts(c)}));}
 function extent(){if(s.layout==='rack')return {x:FRAME.x,y:FRAME.y,r:FRAME.x+FRAME.w,b:FRAME.y+FRAME.h};const all=centroids();return all.length?{x:Math.min(...all.map(c=>c.x)),y:Math.min(...all.map(c=>c.y)),r:Math.max(...all.map(c=>c.x+c.w)),b:Math.max(...all.map(c=>c.y+c.h))}:{x:0,y:0,r:780,b:470};}
 function layout(recenter=false){const w=scroll.clientWidth,h=scroll.clientHeight;if(!w||!h)return;const ex=extent();displayW=Math.max(1400,ex.r+90);displayH=Math.max(900,ex.b+100);
 if(auto&&s.layout==='rack'){const sx=(w-24)/FRAME.w,sy=(h-63)/FRAME.h;level=range(Math.min(sx,sy),w<610&&!forceOverview ? .76 : .31,1.5);}else if(auto){const sx=(w-42)/(ex.r-ex.x+38),sy=(h-90)/(ex.b-ex.y+36);level=range(Math.min(sx,sy),.56,1.18);}
 paper.style.width=displayW+'px';paper.style.height=displayH+'px';paper.style.transform='scale('+level+')';spacer.style.width=Math.max(displayW*level,w)+'px';spacer.style.height=Math.max(displayH*level,h)+'px';
 for(const layer of [leads,front]){layer.setAttribute('viewBox','0 0 '+displayW+' '+displayH);layer.setAttribute('width',displayW);layer.setAttribute('height',displayH);}
 zoomText.textContent=Math.round(level*100)+'%';zoomOut.disabled=level<=.31;zoomIn.disabled=level>=1.8;
 if(recenter||(!originInit&&s.components.length)){scroll.scrollLeft=s.layout==='rack'&&w<610&&!forceOverview?Math.max(0,FRAME.x*level-8):Math.max(0,(ex.r+ex.x)*level/2-w/2);scroll.scrollTop=Math.max(0,(ex.b+ex.y)*level/2-(h-18)/2);originInit=true}
 }
 function zoom(newLevel,ax=scroll.clientWidth/2,ay=scroll.clientHeight/2){
  const next=range(newLevel,.31,1.8);if(next===level)return;
  const x=(scroll.scrollLeft+ax)/level,y=(scroll.scrollTop+ay)/level;
  auto=false;level=next;layout();
  scroll.scrollLeft=x*level-ax;scroll.scrollTop=y*level-ay;
 }
 const point=(x,y)=>{const rect=paper.getBoundingClientRect();return {x:(x-rect.left)/level,y:(y-rect.top)/level}};
 function previewDrag(){
  dragFrame=0;
  if(!ptr?.moved)return;
  const c=s.components.find(q=>q.id===ptr.id);
  if(!c)return;
  const p=point(ptr.clientX,ptr.clientY),g=geom(c);
  temp={id:c.id,x:range(ptr.x+p.x-ptr.start.x,0,Math.max(0,displayW-g.w)),
    y:range(ptr.y+p.y-ptr.start.y,0,Math.max(0,displayH-g.h))};
  const el=cache.get(c.id)?.el;
  if(el)el.style.transform=moduleTransform(c);
  if(s.layout==='rack'){const over=bayAt(p.x,p.y);if((over?.i??null)!==dropSlot)dropMark(over,c);}
  drawLeads(c.id);
 }
 function clearDrag(){
  cancelAnimationFrame(dragFrame);dragFrame=0;
  const d=ptr;if(!d)return;
  ptr=null;temp=null;
  const el=cache.get(d.id);
  el?.el.classList.remove('gb-dragging');
  if(el?.hd.hasPointerCapture(d.num))el.hd.releasePointerCapture(d.num);
  if(dropSlot!==null)dropMark(null,null);
  return d;
 }
 function livePoint(c){return temp?.id===c.id?{...c,x:temp.x,y:temp.y}:c;}
 function endpoint(id,pin){const c=s.components.find(q=>q.id===id);if(!c)return null;const p=jacks(c).find(q=>String(q.id)===String(pin));if(!p)return null;
 const {w,h,a}=geom(c), theta=a*Math.PI/180,px=p.x-w/2,py=p.y-h/2,pos=livePoint(c);
 return {x:pos.x+w/2+Math.cos(theta)*px-Math.sin(theta)*py,y:pos.y+h/2+Math.sin(theta)*px+Math.cos(theta)*py};}
 function hint(str,dismissible=false){
  const sig=JSON.stringify([str,dismissible]);if(sig===lastHint)return;
  lastHint=sig;message.replaceChildren();message.hidden=!str;
  if(!str)return;
  message.append(document.createTextNode(str));
  if(dismissible){
   const stop=btn('Cancel current board action','×',()=>{lastUserPoint=null;actions.cancel?.();scroll.focus({preventScroll:true});status();drawLeads()});
   message.append(stop);
  }
 }
 function status(){
  if(v.pendingPin){
   const cp=s.components.find(c=>c.id===v.pendingPin.id),p=cp&&jacks(cp).find(p=>p.id===v.pendingPin.pin);
   return hint('Lead from '+(cp?.id||'')+' '+(p?.label||v.pendingPin.pin)+'. Select the other socket.',true);
  }
  if(v.placeType&&s.layout==='rack')return hint('Select an empty bay for '+(CATALOG[v.placeType]?.label||'module')+'.',true);
  if(v.placeType)return hint('Select a spot to place '+(CATALOG[v.placeType]?.label||'module')+'.',true);
  if(focusMode){
   if(!v.selectedId)return hint((s.wires||[]).length?'Select a module or lead to trace.':'No leads to trace.');
   if(cache.has(v.selectedId)&&!(s.wires||[]).some(w=>w.from.id===v.selectedId||w.to.id===v.selectedId))return hint('No leads connected to '+v.selectedId+'.');
  }
  hint('');
 }
 function dropMark(hover,current,type=null){
  dropSlot=hover?.i??null;
  for(const [i,b]of bays.entries()){
   const other=s.components.find(p=>p.slot===i);
   const ok=type?(fitsBay(type,i)&&!other):current&&(fitsBay(current.type,i)&&(!other||fitsBay(other.type,current.slot)));
   const value=hover?.i===i?(ok?'ok':'reject'):'';
   b.dataset.drop=value;if(other)cache.get(other.id)?.el.setAttribute('data-drop',value);
  }
 }
 function moduleTransform(c){
  const pos=livePoint(c),rotation='rotate('+(+c.rotation||0)+'deg)';
  return pos===c?rotation:'translate('+(pos.x-c.x)+'px,'+(pos.y-c.y)+'px) '+rotation;
 }
 function disp(c){const {w,h}=geom(c),el=cache.get(c.id)?.el;if(el){el.style.width=w+'px';el.style.height=h+'px';el.style.left=c.x+'px';el.style.top=c.y+'px';el.style.transform=moduleTransform(c);}}
 function addModule(c){
 const el=node('section','gb-module',modules);el.dataset.componentId=c.id;const hd=node('button','gb-handle',el);hd.type='button';hd.title='Drag to move; use arrow keys when focused';const idtag=node('span','gb-id',hd);hd.append(' ');const nm=node('strong','gb-name',hd),grip=node('span','gb-grip',hd);grip.setAttribute('aria-hidden','true');const face=node('div','gb-face',el),sock=node('div','gb-sockets',el);
 const obj={el,hd,idtag,nm,grip,face,sock,ports:[],sig:null,type:null};cache.set(c.id,obj);
 face.addEventListener('click',e=>{const btn=e.target.closest('button[data-field]');if(!btn||v.pendingPin||v.placeType)return;e.stopPropagation();const cc=s.components.find(z=>z.id===c.id),key=btn.dataset.field;if(cc&&['closed','s1','s2','s3'].includes(key)){actions.update?.(c.id,{[key]:!cc.params?.[key]});face.querySelector('[data-field="'+key+'"]')?.focus({preventScroll:true});}});

 el.addEventListener('pointerdown',e=>{
  if(!e.isPrimary||e.button!==0||ptr||pan||v.placeType||v.pendingPin||(!e.target.closest('.gb-handle')&&(s.layout!=='rack'||e.target.closest('button,input,select,a'))))return;
  const cc=s.components.find(z=>z.id===c.id);if(!cc)return;
  hd.setPointerCapture(e.pointerId);
  ptr={id:c.id,num:e.pointerId,start:point(e.clientX,e.clientY),screenX:e.clientX,screenY:e.clientY,x:cc.x,y:cc.y,moved:false};
  actions.select?.(c.id);
 });
 function track(e){
  if(!ptr.moved&&Math.hypot(e.clientX-ptr.screenX,e.clientY-ptr.screenY)<4)return;
  if(!ptr.moved){ptr.moved=true;el.classList.add('gb-dragging');}
  ptr.clientX=e.clientX;ptr.clientY=e.clientY;
 }
 hd.addEventListener('pointermove',e=>{
  if(ptr?.id!==c.id||ptr.num!==e.pointerId)return;
  track(e);
  if(ptr.moved&&!dragFrame)dragFrame=requestAnimationFrame(previewDrag);
 });
 const finish=(e,commit)=>{
  if(ptr?.id!==c.id||ptr.num!==e.pointerId)return;
  // The release can arrive before the next animation frame or at a new point.
  if(commit){track(e);cancelAnimationFrame(dragFrame);if(ptr.moved)previewDrag();}
  const t=temp,c0=s.components.find(z=>z.id===c.id);clearDrag();
  if(t&&commit&&c0){
   if(s.layout==='rack'){const p=point(e.clientX,e.clientY);actions.moveSlot?.(c.id,bayAt(p.x,p.y)?.i);}
   else{auto=false;actions.move?.(c.id,t.x,t.y);}
  }
  const cc=s.components.find(z=>z.id===c.id);if(cc)disp(cc);
  drawLeads();
 };
 hd.addEventListener('pointerup',e=>{const own=ptr?.id===c.id;finish(e,true);if(own&&hd.isConnected)hd.focus({preventScroll:true});});
 for(const event of ['pointercancel','lostpointercapture'])hd.addEventListener(event,e=>finish(e,false));
 hd.addEventListener('click',e=>{if(e.detail===0&&!v.pendingPin&&!v.placeType)actions.select?.(c.id);});
 hd.addEventListener('keydown',e=>{const cc=s.components.find(z=>z.id===c.id);if(!cc)return;
 if(e.key==='Delete'&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.shiftKey){e.preventDefault();e.stopPropagation();if(!e.repeat&&!v.pendingPin&&!v.placeType)actions.removeComponent?.(c.id,{focusBoard:true});return;}
 if(e.key==='Enter'||e.key===' '){e.preventDefault();actions.select?.(c.id);return;}
 const d=({'ArrowLeft':[-1,0],'ArrowRight':[1,0],'ArrowUp':[0,-1],'ArrowDown':[0,1]})[e.key];if(!d||v.pendingPin)return;e.preventDefault();if(s.layout==='rack'){const cur=BAYS[cc.slot],nr=cur.row+d[1],nc=cur.col+d[0];if(nc>=0&&nc<3&&nr>=0&&nr<3)actions.moveSlot?.(c.id,3*nr+nc);return;}auto=false;const step=e.shiftKey?60:20;const g=geom(cc);actions.move?.(c.id,range(cc.x+d[0]*step,0,displayW-g.w),range(cc.y+d[1]*step,0,displayH-g.h));});
 // Pressing a faceplate focuses its handle, so Delete, R and the arrows act on what was pressed.
 el.addEventListener('click',e=>{if(e.target.closest('.gb-jack,.gb-handle'))return;actions.select?.(c.id);if(e.detail&&!v.pendingPin&&!v.placeType)hd.focus({preventScroll:true});});return obj;
 }
 function syncModule(c,connected){const info=parts(c).info, obj=cache.get(c.id)||addModule(c);obj.el.dataset.kind=c.type;obj.el.classList.toggle('gb-selected',v.selectedId===c.id);
 const name=info.label||NAMES[c.type]||c.type;obj.nm.textContent=name;obj.idtag.textContent=c.id;const bay=BAYS[c.slot];obj.el.dataset.slot=bay?.code||'';obj.el.dataset.half=String(bay?.row===1);obj.grip.classList.toggle('g24-rack-id',!!bay);obj.grip.textContent=bay?.code||'';obj.hd.setAttribute('aria-label',bay?name+' '+c.id+', bay '+bay.code+'. Arrow keys move or swap.':name+' '+c.id);obj.el.setAttribute('aria-label',name+' '+c.id);disp(c);
 const r=v.readings?.[c.id];const markup=body(c,r,s);if(markup!==obj.sig){obj.face.innerHTML=markup;obj.sig=markup;}
 if(obj.type!==c.type||obj.geo!==geom(c).h+'/'+geom(c).w){obj.geo=geom(c).h+'/'+geom(c).w;obj.sock.replaceChildren();obj.ports=[];for(const p of jacks(c)){const b=node('button','gb-jack',obj.sock);b.type='button';b.dataset.pin=p.id;
 const pathName=c.type==='wattmeter'?(p.id[0]==='i'?'current':'voltage')+' '+(p.id.endsWith('+')?'positive':'negative'):c.type==='transformer'?(p.id[0]==='h'?'primary':'secondary')+(p.id.endsWith('1')?', dotted end':''):'';
 b.setAttribute('aria-label',c.id+' '+p.label+' socket'+(pathName?' ('+pathName+')':''));
 b.title=c.id+' · '+p.label+(pathName?' · '+pathName:'');b.style.left=p.x+'px';b.style.top=p.y+'px';const cap=node('span','gb-cap',b);cap.setAttribute('aria-hidden','true');const txt=node('span','gb-port-name',b);txt.textContent=p.label;
 b.addEventListener('click',e=>{e.stopPropagation();lastUserPoint=null;actions.pin?.(c.id,p.id);});obj.ports.push([p,b]);}obj.type=c.type;}
 for(const [p,b]of obj.ports){const wires=connected.get(c.id+'\u0000'+p.id)||[];b.classList.toggle('gb-connected',wires.length>0);b.classList.toggle('gb-armed',v.pendingPin?.id===c.id&&v.pendingPin?.pin===p.id);b.setAttribute('aria-pressed',String(v.pendingPin?.id===c.id&&v.pendingPin?.pin===p.id));b.style.setProperty('--gb-line',wires.at(-1)||'#2a3133');const pol=String(p.id).toLowerCase();b.dataset.polarity=(pol==='p'||pol.endsWith('+'))?'positive':(pol==='n'||pol.endsWith('-'))?'negative':pol==='g'?'reference':'general';}
 }
 function drawLeads(movingId=null){
 const keep=new Set(),target=focusMode&&v.selectedId&&!v.placeType?v.selectedId:null;(s.wires||[]).forEach((wire,i)=>{if(movingId!==null&&wire.from.id!==movingId&&wire.to.id!==movingId)return;const a=endpoint(wire.from.id,wire.from.pin),b=endpoint(wire.to.id,wire.to.pin);if(!a||!b)return;const id=wire.id??i,color=jacket(wire,i);keep.add(id);let obj=wireMap.get(id);
 if(!obj){const group=svg('g',{'class':'gb-lead'}),shadow=svg('path',{'class':'gb-wire-under'}),line=svg('path',{'class':'gb-wire'}),core=svg('path',{'class':'gb-wire-shine'}),hit=svg('path',{'class':'gb-wire-hit',role:'button',tabindex:0});const boot=()=>{const g=svg('g',{'class':'gb-boot'});g.append(svg('path',{'class':'gb-boot-tail',d:'M-2.5 7h5v9q-2.5 2-5 0z'}),svg('path',{'class':'gb-boot-body',d:'M-4 -3q4-3 8 0v11l-1.3 2h-5.4l-1.3-2z'}),svg('path',{'class':'gb-boot-ribs',d:'M-3.4 2h6.8M-3.4 4.8h6.8M-2 12h4M-2 14h4'}));return g;};
 const start=boot(),end=boot();group.append(shadow,line,core,start,end);front.append(group);leads.append(hit);obj={group,shadow,line,core,hit,start,end};wireMap.set(id,obj);
 const showPointer=on=>group.classList.toggle('gb-hover-lead',on);
 hit.addEventListener('pointerenter',()=>showPointer(true));hit.addEventListener('pointerleave',()=>showPointer(false));
 hit.addEventListener('focus',()=>group.classList.add('gb-key-lead'));
 hit.addEventListener('blur',()=>group.classList.remove('gb-key-lead'));
 const selectLead=()=>{if(v.pendingPin||v.placeType)return;actions.select?.(id);status();drawLeads()};
 hit.addEventListener('click',e=>{e.stopPropagation();selectLead()});hit.addEventListener('keydown',e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();e.stopPropagation();selectLead()}else if(['Delete','Backspace'].includes(e.key)&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.shiftKey){e.preventDefault();e.stopPropagation();if(!e.repeat&&!v.pendingPin&&!v.placeType)actions.removeWire?.(id,{focusBoard:true});}});}
 const d=wirePath(a,b);if(obj.d!==d){obj.start.setAttribute('transform','translate('+a.x+' '+a.y+')');obj.end.setAttribute('transform','translate('+b.x+' '+b.y+')');for(const el of [obj.shadow,obj.line,obj.core,obj.hit])el.setAttribute('d',d);obj.d=d;}
 if(movingId!==null)return;
 obj.group.style.setProperty('--wire-color',color);const selected=v.selectedId===id,related=target&&(target===id||wire.from.id===target||wire.to.id===target);
 obj.group.classList.toggle('gb-active-lead',selected);obj.group.classList.toggle('gb-muted-lead',Boolean(target&&!related));obj.line.setAttribute('stroke',color);
 obj.hit.setAttribute('aria-pressed',String(selected));
 const aLabel=cache.get(wire.from.id)?.ports.find(([p])=>p.id===wire.from.pin)?.[0].label??wire.from.pin;
 const bLabel=cache.get(wire.to.id)?.ports.find(([p])=>p.id===wire.to.pin)?.[0].label??wire.to.pin;
 obj.hit.setAttribute('aria-label','Lead '+id+' from '+wire.from.id+' '+aLabel+' to '+wire.to.id+' '+bLabel);});
 if(movingId!==null)return;
 for(const [id,o]of wireMap)if(!keep.has(id)){o.group.remove();o.hit.remove();wireMap.delete(id);}
 drawGhost();
 }
 function drawGhost(){
  const a=v.pendingPin&&lastUserPoint&&endpoint(v.pendingPin.id,v.pendingPin.pin);
  if(!a){ghost?.remove();ghost=null;return}
  if(!ghost){ghost=svg('path',{'class':'gb-ghost'});front.append(ghost);}
  ghost.setAttribute('d',wirePath(a,lastUserPoint));
 }
 // Modified wheel belongs to the canvas only. Keep the board point under
 // the cursor steady, except where a real edge clamps the scroll position.
 scroll.addEventListener('wheel',e=>{
  if(!e.ctrlKey)return;
  e.preventDefault();
  if(ptr||pan?.moved)return;
  const unit=e.deltaMode===1?16:e.deltaMode===2?scroll.clientHeight:1,delta=range(e.deltaY*unit,-160,160);
  if(!delta)return;
  const r=scroll.getBoundingClientRect();
  zoom(level*Math.exp(-delta*.00165),e.clientX-r.left-scroll.clientLeft,e.clientY-r.top-scroll.clientTop);
  if(v.pendingPin){lastUserPoint=point(e.clientX,e.clientY);drawGhost();}
 },{passive:false});
 function stopPan(e){
  if(!pan||(e&&pan.id!==e.pointerId))return;
  if(pan.moved)suppressPanClick=true;
  if(pan.origin.hasPointerCapture?.(pan.id))pan.origin.releasePointerCapture(pan.id);
  pan=null;
  scroll.classList.remove('gb-panning');
 }
 scroll.addEventListener('pointerdown',e=>{
  suppressPanClick=false;
  if(!e.isPrimary||e.button!==0||e.pointerType==='touch'||ptr||pan||e.target.closest('.gb-module,.gb-wire-hit,button:not(.g24-bay)'))return;
  const r=scroll.getBoundingClientRect();
  if(e.clientX>=r.left+scroll.clientWidth||e.clientY>=r.top+scroll.clientHeight)return;
  pan={id:e.pointerId,x:e.clientX,y:e.clientY,left:scroll.scrollLeft,top:scroll.scrollTop,moved:false,origin:e.target};
  // Keep receiving motion if the first tiny move crosses the floating hint or
  // another part before the pan threshold. A click keeps its original target.
  pan.origin.setPointerCapture?.(e.pointerId);
 });
 scroll.addEventListener('pointermove',e=>{
  if(!pan||pan.id!==e.pointerId)return;
  if(!(e.buttons&1)){stopPan(e);return;}
  const dx=e.clientX-pan.x,dy=e.clientY-pan.y;
  if(!pan.moved){
   if(Math.hypot(dx,dy)<5)return;
   pan.moved=true;auto=false;
   scroll.classList.add('gb-panning');
   lastUserPoint=null;drawGhost();
  }
  e.preventDefault();
  scroll.scrollLeft=pan.left-dx;scroll.scrollTop=pan.top-dy;
 });
 for(const ev of ['pointerup','pointercancel','lostpointercapture'])scroll.addEventListener(ev,stopPan);
 scroll.addEventListener('click',e=>{
  if(!suppressPanClick||e.detail===0)return;
  suppressPanClick=false;
  e.preventDefault();e.stopPropagation();
 },true);
 scroll.addEventListener('dragover',e=>{if(e.dataTransfer?.types?.includes('application/x-galvani-component')){e.preventDefault();e.dataTransfer.dropEffect='copy';paper.classList.add('gb-drop');}});
 scroll.addEventListener('dragleave',e=>{if(!scroll.contains(e.relatedTarget))paper.classList.remove('gb-drop');});
 scroll.addEventListener('drop',e=>{const type=e.dataTransfer?.getData('application/x-galvani-component');if(!type||!CATALOG[type])return;e.preventDefault();paper.classList.remove('gb-drop');const p=point(e.clientX,e.clientY),info=CATALOG[type];if(s.layout==='rack'){const b=bayAt(p.x,p.y);actions.dropRack?.(type,b?.i);return;}actions.add?.(type,range(p.x,0,displayW-info.width),range(p.y,0,displayH-info.height));});
 paper.addEventListener('click',e=>{
  if(!v.placeType||s.layout!=='rack')return;
  const m=e.target.closest('.gb-module');if(!m)return;
  const c=s.components.find(q=>q.id===m.dataset.componentId);if(!c)return;
  e.preventDefault();e.stopPropagation();actions.addSlot?.(v.placeType,c.slot);
 },true);
 paper.addEventListener('pointermove',e=>{if(!v.pendingPin||pan?.moved||e.pointerType==='touch')return;lastUserPoint=point(e.clientX,e.clientY);drawGhost();});
 paper.addEventListener('pointerleave',()=>{if(v.pendingPin){lastUserPoint=null;drawGhost();}});
 paper.addEventListener('click',e=>{if(e.target.closest('.gb-module,.gb-wire-hit,.g24-bay'))return;
 const rect=scroll.getBoundingClientRect();if(e.detail>0&&(e.clientX<rect.left||e.clientY<rect.top||e.clientX>=rect.left+scroll.clientWidth||e.clientY>=rect.top+scroll.clientHeight))return;
 const p=point(e.clientX,e.clientY);
 if(v.placeType&&s.layout==='rack'){actions.dropRack?.(v.placeType,bayAt(p.x,p.y)?.i);return;}if(v.placeType){let info=CATALOG[v.placeType]||{};actions.place?.(range(p.x,0,displayW-(info.width||180)),range(p.y,0,displayH-(info.height||150)));}else{lastUserPoint=null;actions.cancel?.();actions.select?.(null);status();drawLeads();}});
 shell.addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopPropagation();stopPan();if(ptr){const {id}=clearDrag(); const c=s.components.find(q=>q.id===id);if(c)disp(c);}lastUserPoint=null;actions.cancel?.();status();drawLeads();}
 if(e.target===scroll&&(e.key==='Enter'||e.key===' ')&&v.placeType){e.preventDefault();if(s.layout==='rack'){actions.add?.(v.placeType);return;}const p=point(scroll.getBoundingClientRect().left+scroll.clientWidth/2,scroll.getBoundingClientRect().top+scroll.clientHeight/2);actions.place?.(p.x,p.y);}});
 const ro=typeof ResizeObserver!=='undefined'?new ResizeObserver(()=>layout(auto)):null;ro?.observe(scroll);
 return {render(state,view={}){const layoutChange=s.layout!==state.layout;s=state;v=view;paper.dataset.layout=s.layout==='rack'?'rack':'free';chassis.hidden=s.layout!=='rack';if(layoutChange){clearDrag();auto=true;forceOverview=false;originInit=false;}if(s.layout==='rack')for(const [i,b]of bays.entries()){const c=s.components.find(q=>q.slot===i);b.dataset.occupied=String(!!c);b.tabIndex=c?-1:0;b.setAttribute('aria-label','Bay '+BAYS[i].code+', '+(BAYS[i].row===1?'half-height':'full-height')+', '+(c?c.id:'empty. Install module'));b.dataset.compatible=String(!v.placeType||fitsBay(v.placeType,i));}const ids=new Set(s.components.map(c=>c.id));for(const [key,obj]of cache)if(!ids.has(key)){if(ptr?.id===key)clearDrag();obj.el.remove();cache.delete(key);}const connected=new Map();(s.wires||[]).forEach((wire,i)=>{for(const p of [wire.from,wire.to]){const key=p.id+'\u0000'+p.pin;connected.set(key,[...(connected.get(key)||[]),jacket(wire,i)]);}});
 for(const c of s.components)syncModule(c,connected);
 if(!v.pendingPin)lastUserPoint=null;paper.classList.toggle('gb-placing',!!v.placeType);paper.classList.toggle('gb-patching',!!v.pendingPin);drawLeads();status();layout();},
 fit(overview=false){auto=true;forceOverview=overview;layout(true)},zoomBy(factor){zoom(level*factor)},
 reveal(id){const o=cache.get(id);if(!o)return;const a=o.el.getBoundingClientRect(),b=scroll.getBoundingClientRect();const delta=(p,q,u,v)=>p<u?p-u-14:q>v?q-v+14:0;scroll.scrollBy(delta(a.left,a.right,b.left,b.right),delta(a.top,a.bottom,b.top,b.bottom));},
 focusEquipment(id){const target=cache.get(id)?.hd;if(target)target.focus();return !!target;},
 focusLead(id){const target=wireMap.get(id)?.hit;if(target)target.focus();return !!target;},
 focusJack({id,pin}){const target=cache.get(id)?.ports.find(([p])=>p.id===pin)?.[1];if(target)target.focus();return !!target;},
 focusEmptyBay(slot){const target=bays[slot];if(s.layout==='rack'&&target?.dataset.occupied==='false'){target.focus();return true;}return false;},
 focusPatchboard(){scroll.focus({preventScroll:true});},
 destroy(){clearDrag();ro?.disconnect();shell.remove();host.classList.remove('gb-host');}};
}
