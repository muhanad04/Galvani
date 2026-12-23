import {readQuantity} from './quantity.mjs';
import {renderEquipmentDetail25} from './equipment-art25.mjs';
import {BAYS,fitsBay} from './rack24.mjs';
import {isDedicatedMotorBench} from './motor22-board.mjs';
// Property editor and stationary measurement strip for the shared patch board.
import {CATALOG} from './catalog.mjs';

const SVG='http://www.w3.org/2000/svg';
const path={
  patch:'M4 10a4 4 0 0 1 .8-4.6l2.8-2.8a4 4 0 0 1 5.7 5.7l-1.4 1.4m0-4a4 4 0 0 1-.8 4.6l-2.8 2.8a4 4 0 0 1-5.7-5.7L4 6',
  unplug:'M6 10 2 14m1-7 6 6M4 8l3.4-3.4 4 4L8 12m1.5-5.5 3-3m-5-1 1-1m6 6 1-1',
  rotate:'M3 7A5.3 5.3 0 1 1 4.1 12M3 3v4h4',
  trash:'M2.5 4.5h11m-8-2h5m-7 2 .7 9h6.6l.7-9m-5.5 2v5m3-5v5',
  arrow:'M3 8h9m-4-4 4 4-4 4',
  cross:'M2.5 6.5V2.5h4m3 0h4v4m0 3v4h-4m-3 0h-4v-4',
  wave:'M1 8h2c1.5 0 1.5-5 3-5s2.5 10 4 10 1.5-5 3-5h2'
};
const fmtDecimal=(v,d=3)=>Number(v.toPrecision(d)).toString().replace('-', '−');
const phaseText=v=>fmtDecimal(Math.abs(v)<.005?0:v,4)+'°';
const formatField=v=>Number.isFinite(v)?String(Number(v.toPrecision(12))):'';
function metric(value,unit){
  if(!Number.isFinite(value))return {digits:'—',unit};
  const mag=Math.abs(value); const choices=[[1e9,'G'],[1e6,'M'],[1e3,'k'],[1,''],[1e-3,'m'],[1e-6,'µ'],[1e-9,'n'],[1e-12,'p']];
  const [n,p]=mag===0?[1,'']:choices.find(([n])=>mag>=n)??choices[choices.length-1];
  const x=value/n;
  // Never round a near-boundary result into a misleading 1000 in the old unit.
  if(Math.abs(Number(x.toPrecision(4)))>=1000&&n<1e9)return metric(Math.sign(value)*n*1000,unit);
  return {digits:fmtDecimal(x,4),unit:p+unit};
}
function shortValue(v,unit){const b=metric(v,unit);return b.digits+' '+b.unit}
export {shortValue as formatMeterValue};
function elem(tag,cls,txt){const e=document.createElement(tag);if(cls)e.className=cls;if(txt!=null)e.textContent=txt;return e}
function svg(tag,attrs={}){const e=document.createElementNS(SVG,tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);return e}
function icon(name){const el=svg('svg',{viewBox:'0 0 16 16',width:16,height:16,'aria-hidden':true,focusable:false});el.append(svg('path',{d:path[name],fill:'none',stroke:'currentColor','stroke-width':1.35,'stroke-linejoin':'round','stroke-linecap':'round'}));return el}
function button(cls,txt,action,ic){const e=elem('button',cls);e.type='button';if(ic)e.append(icon(ic));if(txt)e.append(document.createTextNode(txt));e.addEventListener('click',action);return e}
function txt(node,text){if(node.textContent!==text)node.textContent=text}
function sectionTitle(parent,title,extra){const row=elem('div','gp-section-title');row.append(elem('h2','',title));if(extra)row.append(extra);parent.append(row)}
function placeholder(parent,ic,text){const box=elem('div','gp-placeholder');box.append(icon(ic),elem('p','',text));parent.append(box)}
const keyFor=p=>p.id+'\u0000'+p.pin;
const endpoint=(partMap,p)=>{const part=partMap.get(p.id);const c=CATALOG[part?.type]?.pins.find(x=>x.id===p.pin);return p.id+' · '+(c?.label??p.pin)};
const isValid=r=>r?.status==='ok'&&Number.isFinite(r.value);
function reason(r,power){
  if(!power||r?.status==='off')return 'Power off';
  if(r?.status==='error')return 'Not solved';
  if(r?.status==='overrange')return r.reason || 'Over range';
  if(r?.reason==='floating-reference')return 'No shared reference';
  if(r?.reason==='unenergized')return 'No energized path';
  if(r?.reason==='unpatched')return 'Patch both terminals';
  return 'Open input';
}
function scopeChannels(r){return ['A','B'].map(k=>[k,r?.channels?.[k]]);}

let seed=0;
export function mountInstruments(inspectorHost,measureHost,actions){
  if(!inspectorHost||!measureHost)throw Error('Galvani needs both instrument panel hosts.');
  const uid='gv-panel-'+(++seed);
  inspectorHost.classList.add('gp-pane');measureHost.classList.add('gp-pane');
  let state,view,result,parts=new Map(),wires=new Map(),connections=new Map(),selected=null,insKey,editors=[],pins=[];
  let labTitleData=null,labMessage,metricList,metricCards=new Map(),selectedStatus;
  const lookup=(id,pin)=>connections.get(keyFor({id,pin}))??[];
  const rkey=c=>CATALOG[c.type]?.label??c.type;
  function buildInspector(part,wire){
    inspectorHost.replaceChildren();editors=[];pins=[];selectedStatus=null;
    const indicator=elem('span','gp-small-id',part?.id??wire?.id??'');
    sectionTitle(inspectorHost,'Inspector',part||wire?indicator:null);
    if(!part&&!wire){placeholder(inspectorHost,'cross','Select a module or lead.');return}
    if(wire){
      inspectorHost.append(elem('h3','gp-component-name','Patch lead'));
      const route=elem('div','gp-route');
      for(const [i,end] of [wire.from,wire.to].entries()){
        if(i)route.append(icon('arrow'));
        const b=button('gp-endpoint',endpoint(parts,end),()=>actions.select(end.id)); b.title='Inspect '+end.id;route.append(b);
      }
      inspectorHost.append(route,button('gp-action gp-danger','Remove lead',()=>actions.remove(wire.id),'trash'));return;
    }
    const meta=CATALOG[part.type];
    inspectorHost.append(elem('h3','gp-component-name',rkey(part)));
    const construction=renderEquipmentDetail25(part);
    if(construction)inspectorHost.append(construction);
    const motorSupply=part.type==='three-phase-source'&&isDedicatedMotorBench(state);
    if(motorSupply){
      inspectorHost.append(elem('p','gp-component-note','Set voltage and frequency in Motor bench. Phase order is ABC.'));
    }else if(meta?.fields?.length){
      const group=elem('div','gp-params');
      meta.fields.forEach((f,i)=>{
        const field=elem('div','gp-field');
        const inputId=uid+'-f'+i;
        const lab=elem('label','gp-label',f.label);lab.htmlFor=inputId;field.append(lab);
        const scale=f.scale??1;
        if(f.type==='boolean'){
          const toggle=elem('div','gp-toggle');
          const inp=elem('input');inp.id=inputId;inp.type='checkbox';inp.setAttribute('role','switch');
          const track=elem('span','gp-track');track.setAttribute('aria-hidden','true');
          const status=elem('span','gp-toggle-state');status.setAttribute('aria-hidden','true');
          const tl=elem('label','gp-toggle-hit');tl.htmlFor=inputId;tl.append(inp,track,status);toggle.append(tl);field.append(toggle);
          inp.addEventListener('change',()=>actions.update(part.id,{[f.key]:inp.checked}));
          editors.push(v=>{inp.checked=!!v;txt(status,f.key==='loaded'?(v?'Loaded':'Ideal'):f.key==='reverseSequence'?(v?'ACB':'ABC'):(v?'Closed':'Open'))});
        }else{
          const holder=elem('div','gp-input-wrap');const inp=elem('input','gp-input');
          inp.type='text';inp.title='Accepts prefixes, for example '+(f.unit==='Ω'?'4.7k':f.unit==='µF'?'220n':f.unit==='mH'?'10m':'1.5e3');inp.id=inputId;inp.autocomplete='off';inp.spellcheck=false;
          const unit=elem('span','gp-unit',f.unit??'');unit.id=inputId+'-unit';
          const error=elem('div','gp-field-error');error.id=inputId+'-error';error.hidden=true;
          error.setAttribute('aria-live','polite');inp.setAttribute('aria-describedby',[f.unit&&unit.id,error.id].filter(Boolean).join(' '));
          holder.append(inp,unit);field.append(holder,error);
          let savedDisplay='',dirty=false;
          const clear=()=>{inp.removeAttribute('aria-invalid');holder.classList.remove('has-error');txt(error,'');error.hidden=true};
          const cancel=()=>{inp.value=savedDisplay;dirty=false;clear()};
          function commit(){
            if(!dirty||selected!==part.id)return;
            const x=readQuantity(inp.value,f);
            if(x===null||!Number.isFinite(x)||!Number.isFinite(x*scale)||(f.min!=null&&x<f.min)||(f.max!=null&&x>f.max)){
              const range=f.min!=null&&f.max!=null?formatField(f.min)+' to '+formatField(f.max)+(f.unit?' '+f.unit:''):f.min!=null?'at least '+formatField(f.min):f.max!=null?'at most '+formatField(f.max):'a finite number';
              inp.setAttribute('aria-invalid','true');holder.classList.add('has-error');error.hidden=false;txt(error,'Enter '+range+'.');return;
            }
            dirty=false;clear();
            if(x*scale!==parts.get(part.id)?.params?.[f.key])actions.update(part.id,{[f.key]:x*scale});
            savedDisplay=formatField(x);inp.value=savedDisplay;
          }
          inp.addEventListener('input',()=>{dirty=true;clear()});inp.addEventListener('blur',commit);
          inp.addEventListener('keydown',e=>{
            if(e.key==='Enter'){e.preventDefault();e.stopPropagation();commit()}
            if(e.key==='Escape'){e.preventDefault();e.stopPropagation();cancel();inp.select()}
          });
          editors.push(v=>{savedDisplay=formatField(v/scale);if(!dirty&&inp.value!==savedDisplay)inp.value=savedDisplay});
        }
        editors[editors.length-1].field=f;editors[editors.length-1].container=field;group.append(field);
      });inspectorHost.append(group);
    }
    const head=elem('h4','gp-subtitle','Terminals');inspectorHost.append(head);
    const rows=elem('div','gp-pins');
    for(const p of meta?.pins??[]){
      const row=elem('div','gp-pin');
      const patch=button('gp-socket-btn','',()=>actions.pin(part.id,p.id));
      const sock=elem('i','gp-socket');sock.setAttribute('aria-hidden','true');
      const names=elem('span','gp-pin-names');const title=elem('span','gp-pin-label',p.label), dest=elem('span','gp-pin-map');names.append(title,' ',dest);
      patch.append(sock,names);const cut=button('gp-unplug','',()=>actions.disconnect(part.id,p.id),'unplug');row.append(patch,cut);rows.append(row);
      pins.push({p,dest,patch,cut,row});
    }
    inspectorHost.append(rows);
    const bar=elem('div','gp-actions');
    const rotate=button('gp-action','Rotate',()=>actions.rotate(part.id),'rotate');
    rotate.title='Rotate '+part.id+' by 90 degrees';
    if(state.layout==='rack'){
      const label=elem('label','g24-move-label','Move to bay '),to=elem('select');to.setAttribute('aria-label','Move to bay for '+part.id);
      for(const b of BAYS){const other=state.components.find(c=>c.slot===b.i);const o=new Option(b.code+(other&&other.id!==part.id?' · swap '+other.id:''),b.i);o.disabled=!fitsBay(part.type,b.i)||(other&&!fitsBay(other.type,part.slot));to.add(o);}
      to.value=part.slot;to.addEventListener('change',()=>{actions.moveSlot(part.id,Number(to.value));inspectorHost.querySelector('.g24-move-label select')?.focus({preventScroll:true});});label.append(to);bar.append(label);
    }else bar.append(rotate);
    bar.append(button('gp-action gp-danger','Remove',()=>actions.remove(part.id),'trash'));inspectorHost.append(bar);
  }
  function renderInspector(){
    const part=parts.get(view.selectedId),wire=!part&&wires.get(view.selectedId);
    selected=part?.id??wire?.id??null;
    const sk=part?['part',part.id,part.type].join('/'):wire?['wire',wire.id,keyFor(wire.from),keyFor(wire.to)].join('/'):'empty';
    const signature=sk+'|'+(part?.type==='three-phase-source'&&isDedicatedMotorBench(state))+'|'+(state.layout??'')+'|'+(state.layout==='rack'&&part?state.components.map(p=>p.id+':'+p.slot).join(','):'');if(insKey!==signature){insKey=signature;buildInspector(part,wire)}
    if(!part)return;
    for(const update of editors){
      if(part.type==='voltmeter'&&update.field.key==='inputResistance')update.container.hidden=!part.params?.loaded;
      update(part.params?.[update.field.key]??CATALOG[part.type].defaults?.[update.field.key]);
    }
    for(const {p,dest,patch,cut,row} of pins){
      const ends=lookup(part.id,p.id);const label=ends.map(end=>endpoint(parts,end)).join(', ');
      const pending=view.pendingPin?.id===part.id&&view.pendingPin?.pin===p.id;
      const hint=ends.length?label:'Not connected';
      txt(dest,hint);
      row.classList.toggle('is-pending',pending);row.classList.toggle('is-patched',!!ends.length);
      patch.setAttribute('aria-pressed',String(pending));
      patch.title=(view.pendingPin?'Patch to ':'Patch from ')+part.id+' · '+p.label;
      cut.hidden=!ends.length;
      cut.title='Disconnect '+(ends.length===1?'lead':'all '+ends.length+' leads')+' at '+part.id+' · '+p.label;
      cut.setAttribute('aria-label',cut.title);
    }
  }
  function makeCard(part){
    const card=elem('article','gp-reading');card.setAttribute('aria-label',part.id+' '+rkey(part));
    const heading=button('gp-read-heading','',()=>actions.select(part.id));heading.title='Inspect '+part.id;
    heading.append(elem('span','gp-meter-label',rkey(part)),elem('span','gp-small-id',part.id));
    const body=elem('div','gp-read-body');card.append(heading,body);return {card,body,id:part.id,sig:null};
  }
  function simpleRead(read,state,part){
    const row=elem('div','gp-value-line');
    const ok=state.power&&isValid(read);
    const watts=part.type==='wattmeter';
    const unit=read?.unit??(part.type==='ammeter'?'A':watts?'W':'V');
    const f=metric(ok?read.value:null,unit);
    row.append(elem('span','gp-digits',state.power&&read?.status==='overrange'?'OL':f.digits),elem('span','gp-read-unit',f.unit));
    const sub=elem('div','gp-read-caption');
    if(!ok)txt(sub,reason(read,state.power));
    else if(watts)txt(sub,state.mode==='ac'?'AC active power':'DC power');
    else if(read.rms)txt(sub,'RMS'+(Number.isFinite(read.phase)&&read.value!==0?'  ·  ∠ '+phaseText(read.phase):''));
    else txt(sub,'DC');
    if(part.type==='voltmeter'&&part.params?.loaded){
      const load=part.params.inputResistance;
      if(Number.isFinite(load)){
        const tail=Number.isFinite(read?.inputCurrent?.value)?' · '+shortValue(read.inputCurrent.value,'A')+' input current':'';
        return [row,sub,elem('div','gp-read-caption',shortValue(load,'Ω')+' input'+tail)];
      }
    }
    if(watts&&ok&&state.mode==='ac'){
      const measures=elem('dl','gp-power-values');
      for(const [key,v,unit] of [['Q',read.reactive,'var'],['S',read.apparent,'VA'],['PF',read.powerFactor,'']]){
        const label=elem('dt','',key);
        const val=elem('dd','',Number.isFinite(v)?unit?shortValue(v,unit):fmtDecimal(v,4):'—');
        measures.append(label,val);
      }
      return [row,sub,measures];
    }
    return [row,sub];
  }
  function oscRead(read,state){
    const out=[];
    const all=scopeChannels(read);
    const correct=([,r])=>state.power&&isValid(r)&&(!r.rms||Number.isFinite(r.phase)||r.value===0);
    const usable=all.filter(correct);
    const box=elem('div','gp-scope-traces');
    if(usable.length&& (state.mode!=='ac'||(Number.isFinite(state.frequency)&&state.frequency>0))){
      const ac=state.mode==='ac', peak=r=>r.value*(r.rms?Math.SQRT2:1);
      const magnitude=Math.max(...usable.map(([,r])=>Math.abs(peak(r))));
      const ideal=magnitude/2.7, base=ideal>0?10**Math.floor(Math.log10(ideal)):1;
      const vdiv=([1,2,5,10].find(x=>x*base>=ideal)??10)*base;
      const W=236,H=103, left=24, right=233, mid=51.5, top=5, dx=(right-left)/8,dy=(mid-top)/3;
      const chart=svg('svg',{viewBox:'0 0 '+W+' '+H,width:'100%',class:'gp-scope-chart',role:'img','aria-label':ac?'Two periods of the solved steady-state voltage':'Solved DC voltage levels'});
      const g=svg('g',{stroke:'#dce3e5','stroke-width':.7});
      for(let i=0;i<=8;i++){const x=left+i*dx;g.append(svg('line',{x1:x,y1:top,x2:x,y2:H-top}))}
      for(let j=-3;j<=3;j++){const y=mid+j*dy;g.append(svg('line',{x1:left,y1:y,x2:right,y2:y,stroke:j===0?'#88949a':'#dce3e5'}))}
      chart.append(g);const zero=svg('text',{x:left-4,y:mid+3,'text-anchor':'end',fill:'#4d5961','font-size':8});zero.textContent='0 V';chart.append(zero);
      for(const [k,r] of usable){
        let d='';for(let i=0;i<=128;i++){
          const t=i/128, angle=(Number.isFinite(r.phase)?r.phase:0)*Math.PI/180;
          const volt=ac&&r.rms?peak(r)*Math.cos(4*Math.PI*t+angle):r.value;
          const x=left+t*(right-left), y=mid-volt/vdiv*dy; d+=(i?'L':'M')+x.toFixed(2)+' '+y.toFixed(2);
        }
        const attr={d,class:'gp-trace-'+k,fill:'none',stroke:k==='A'?'#0f62fe':'#006b58','stroke-width':k==='A'?1.9:1.65};
        if(k==='B')attr['stroke-dasharray']='4 2';chart.append(svg('path',attr));
      }
      box.append(chart);
      const scale=elem('div','gp-timebase');
      scale.append(elem('span','',shortValue(vdiv,'V')+'/div'),elem('span','',ac?shortValue(2/state.frequency/8,'s')+'/div':'DC level'));
      box.append(scale);out.push(box);
    }
    const legend=elem('div','gp-channel-list');
    for(const [k,r] of all){
      const row=elem('div','gp-channel');const glyph=elem('span','gp-channel-glyph ch-'+k,k);row.append(glyph);
      const status=correct([k,r])?shortValue(r.value,'V')+(r.rms?' RMS':' DC'):reason(r,state.power);
      row.append(elem('span','gp-channel-val',status));
      if(correct([k,r])&&r.rms&&r.value!==0&&Number.isFinite(r.phase))row.append(elem('span','gp-phase',phaseText(r.phase)));
      legend.append(row);
    }
    out.push(legend);
    return out;
  }
  function renderMetrics(){
    if(!labTitleData){
      labTitleData=elem('span','gp-count');sectionTitle(measureHost,'Measurements',labTitleData);
      labMessage=elem('div','gp-meters-empty');metricList=elem('div','gp-meters');measureHost.append(labMessage,metricList);
      placeholder(labMessage,'wave','Add a meter or scope.');
    }
    const instruments=state.components.filter(c=>['scope','voltmeter','ammeter','wattmeter'].includes(c.type));
    const active=new Set(instruments.map(c=>c.id));
    for(const [k,v] of metricCards)if(!active.has(k)){v.card.remove();metricCards.delete(k)}
    txt(labTitleData,String(instruments.length));labTitleData.setAttribute('aria-label',instruments.length+' instruments');
    labMessage.hidden=!!instruments.length;
    instruments.forEach((p,index)=>{
      let entry=metricCards.get(p.id);
      if(!entry||entry.type!==p.type){entry?.card.remove();entry=makeCard(p);entry.type=p.type;metricCards.set(p.id,entry)}
      if(metricList.children[index]!==entry.card)metricList.insertBefore(entry.card,metricList.children[index]??null);
      const r=result?.readings?.[p.id];
      entry.card.classList.toggle('is-selected',selected===p.id);
      const sig=JSON.stringify([r??null,state.power,state.mode,p.type==='scope'?state.frequency:null]);
      if(entry.sig===sig)return;entry.sig=sig;
      if(p.type==='scope')entry.body.replaceChildren(...oscRead(r,state));
      else entry.body.replaceChildren(...simpleRead(r,state,p));
    });
  }
  return {render(nextState,nextView,nextResult){
    state=nextState;view=nextView??{};result=nextResult;
    parts=new Map(state.components.map(p=>[p.id,p]));wires=new Map(state.wires.map(w=>[w.id,w]));connections=new Map();
    for(const w of state.wires){for(const [a,b] of [[w.from,w.to],[w.to,w.from]]){const k=keyFor(a);if(!connections.has(k))connections.set(k,[]);connections.get(k).push(b)}}
    renderInspector();renderMetrics();
  }};
}
