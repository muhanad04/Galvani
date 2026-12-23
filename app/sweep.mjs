/* Magnitude and phase from the two differential readings on the same AC bench. */
import { evaluateBench } from './engine.mjs';
import { checkFrequency } from './model.mjs';

const normalizePhase=degrees=>((degrees+180)%360+360)%360-180;

export function sweepBench(state,scopeID,{startHz,stopHz,points=61}={}){
  checkFrequency(startHz);checkFrequency(stopHz);
  if(!(stopHz>startHz)) throw new RangeError('Stop frequency must be greater than start frequency.');
  if(!Number.isInteger(points)||points<2||points>121) throw new RangeError('Use 2 to 121 frequency points.');
  if(state?.mode!=='ac'||!state.power) throw new Error('Switch the bench to AC and turn on bench power first.');
  if(!state.components?.some(part=>part.id===scopeID&&part.type==='scope')) throw new Error('Place or select an oscilloscope first.');
  const lnStart=Math.log(startHz),interval=(Math.log(stopHz)-lnStart)/(points-1);
  const rows=Array.from({length:points},(_,i)=>{
    const frequencyHz=i===0?startHz:i===points-1?stopHz:Math.exp(lnStart+i*interval);
    const result=evaluateBench({...state,frequency:frequencyHz});
    const scope=result.readings?.[scopeID]?.channels;
    const [a,b]=[scope?.A,scope?.B];
    const measured=r=>r?.status==='ok'&&r.rms&&Number.isFinite(r.value)&&r.value>=0;
    const row={frequencyHz,inputRMS:measured(a)?a.value:null,outputRMS:measured(b)?b.value:null,gainDb:null,phaseDegrees:null,status:'unresolved'};
    if(result.status==='error')return {...row,status:'solver-error'};
    if(!measured(a)||!measured(b))return row;
    if(a.value===0)return {...row,status:'zero-input'};
    if(b.value===0)return {...row,status:'zero-output'};
    if(!Number.isFinite(a.phase)||!Number.isFinite(b.phase))return row;
    // Subtract logs to avoid overflow/underflow from dividing extreme magnitudes.
    return {...row,gainDb:20*(Math.log10(b.value)-Math.log10(a.value)),phaseDegrees:normalizePhase(b.phase-a.phase),status:'ok'};
  });
  return {scopeID,startHz,stopHz,rows};
}

export function sweepCSV(sweep){
  return ['frequency_hz,input_v_rms_a,output_v_rms_b,gain_db_b_over_a,phase_deg_b_minus_a,status',
    ...sweep.rows.map(row=>[row.frequencyHz,row.inputRMS,row.outputRMS,row.gainDb,row.phaseDegrees,row.status].join(','))].join('\r\n')+'\r\n';
}

const SV='http://www.w3.org/2000/svg';
const make=(tag,cls,copy)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(copy!=null)e.textContent=copy;return e;};
const svg=(tag,attrs)=>{const e=document.createElementNS(SV,tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);return e;};
const pretty=(v,n=4)=>Number(v.toPrecision(n)).toString().replace('-','−');
const circuitKey=state=>JSON.stringify([state.mode,state.components.map(({id,type,params})=>[id,type,params]),state.wires]);
function plot(sweep,key,label){
  const values=sweep.rows.map(r=>r[key]).filter(Number.isFinite);
  if(!values.length)return null;
  const W=300,H=118,l=48,r=279,t=18,b=91;
  let lo=Math.min(...values),hi=Math.max(...values);
  if(hi-lo<1){const middle=(hi+lo)/2;lo=middle-.5;hi=middle+.5;}
  else{const gap=(hi-lo)*.08;lo-=gap;hi+=gap;}
  const start=Math.log(sweep.startHz),range=Math.log(sweep.stopHz)-start;
  const x=f=>l+(r-l)*(Math.log(f)-start)/range,y=v=>b-(b-t)*(v-lo)/(hi-lo);
  const s=svg('svg',{viewBox:`0 0 ${W} ${H}`,role:'img','aria-label':`${label}. Vertical range ${pretty(lo)} to ${pretty(hi)}. Frequency axis is logarithmic.`});
  const line=(x1,y1,x2,y2,cls)=>s.append(svg('line',{x1,y1,x2,y2,class:cls}));
  const text=(x,y,v,align='start')=>{const node=svg('text',{x,y,'text-anchor':align});node.textContent=v;s.append(node);};
  for(let i=0;i<=4;i++){
    const h=t+(b-t)*i/4,p=l+(r-l)*i/4;
    line(l,h,r,h,'gsw-grid');line(p,t,p,b,'gsw-grid');
    if(i%2===0)text(l-5,h+3.4,pretty(hi-(hi-lo)*i/4,3),'end');
  }
  text(l,9,label);
  text(l,b+16,pretty(sweep.startHz,3)+' Hz');text(r,b+16,pretty(sweep.stopHz,3)+' Hz','end');
  let path='',linked=false,prev=null;
  for(const row of sweep.rows){
    const v=row[key];
    if(!Number.isFinite(v)){linked=false;prev=null;continue;}
    // Do not draw a line across the +/-180° principal-phase discontinuity.
    if(key==='phaseDegrees'&&prev!==null&&Math.abs(v-prev)>180)linked=false;
    const a=x(row.frequencyHz),c=y(v);path+=(linked?'L':'M')+a.toFixed(2)+' '+c.toFixed(2);
    s.append(svg('circle',{cx:a,cy:c,r:1.15,class:'gsw-point'}));linked=true;prev=v;
  }
  s.append(svg('path',{d:path,class:'gsw-series'}));
  return s;
}

export function mountSweep(host,{getState}){
  if(!host)throw new Error('The analysis panel is missing.');
  const details=make('details','gsw-disclosure');
  const head=make('summary','','Frequency sweep');
  const body=make('div','gsw-body');
  const fields=make('div','gsw-fields');
  function field(c,node){const label=make('label','gsw-field');label.append(make('span','',c),node);fields.append(label);return node;}
  const scope=field('Scope',make('select','gsw-scope'));
  const range=make('div','gsw-range');fields.append(range);
  function endpoint(title){
    const label=make('label','gsw-field');const box=make('input');
    box.type='number';box.inputMode='decimal';box.min='.01';box.max='10000000';box.step='any';
    label.append(make('span','',title),box);range.append(label);return box;
  }
  const start=endpoint('Start (Hz)'),stop=endpoint('Stop (Hz)');
  const actions=make('div','gsw-actions');const run=make('button','gsw-primary','Run sweep'),exporter=make('button','','Save CSV'),enlarge=make('button','','Enlarge graphs');
  run.type=exporter.type=enlarge.type='button';exporter.hidden=enlarge.hidden=true;actions.append(run,exporter,enlarge);
  const feedback=make('p','gsw-feedback');feedback.setAttribute('role','status');
  const output=make('div','gsw-output');
  output.tabIndex=-1;output.setAttribute('role','group');output.setAttribute('aria-label','Frequency sweep results');
  body.append(fields,actions,feedback,output);details.append(head,body);host.append(details);
  const large=make('dialog','gsw-dialog');large.setAttribute('aria-label','Enlarged frequency sweep');
  const largeBar=make('div','gsw-large-bar'),close=make('button','','Close graphs');
  close.type='button';largeBar.append(make('h2','','Frequency sweep'),close);
  const largePlots=make('div','gsw-large-plots');large.append(largeBar,largePlots);host.append(large);
  close.addEventListener('click',()=>large.close());
  large.addEventListener('close',()=>{largePlots.replaceChildren();enlarge.focus()});
  enlarge.addEventListener('click',()=>{
    if(!output.childElementCount||large.open)return;
    largePlots.replaceChildren(...Array.from(output.children,e=>e.cloneNode(true)));
    large.showModal();close.focus();
  });
  let signatures='',init=false,snapshot=null,snapshotLabel='',cached=null;
  function disable(){const state=getState();run.disabled=!state.power||state.mode!=='ac'||!scope.value;exporter.disabled=!cached;}
  function setStatus(text){if(feedback.textContent!==text)feedback.textContent=text;}
  function ranges(frequency){const f=Number.isFinite(frequency)?frequency:100;
    start.value=Number(Math.max(.01,f/10).toPrecision(6));
    stop.value=Number(Math.min(1e7,f*10).toPrecision(6));
  }
  function describe(){
    const state=getState();
    if(cached){
      const stale=snapshot!==circuitKey(state)||snapshotLabel!==scope.value||cached.startHz!==start.valueAsNumber||cached.stopHz!==stop.valueAsNumber;
      if(stale){setStatus('Last run shown. Run the sweep again to apply your changes.');return;}
      const valid=cached.rows.filter(r=>r.status==='ok').length;
      const zero=cached.rows.filter(r=>r.status==='zero-output').length;
      setStatus(valid===cached.rows.length?'':valid?`${valid} of ${cached.rows.length} points resolved.`:zero?'Where B is zero, the gain is −∞ dB and phase is undefined.':'No gain or phase results. Patch both channels and check that A is not zero.');
    }else setStatus(state.mode!=='ac'?'Select AC to run a frequency sweep.':!state.power?'Turn on bench power to run a sweep.':'');
  }
  function paint(results){
    output.replaceChildren();
    const gain=plot(results,'gainDb','Gain B/A (dB)'),phase=plot(results,'phaseDegrees','Phase B − A (°)');
    if(gain)output.append(gain);
    if(phase)output.append(phase);
    if(gain||phase){
      const mid=results.rows[Math.floor(results.rows.length/2)];
      if(mid.status==='ok')output.append(make('p','gsw-point-summary',`At ${pretty(mid.frequencyHz,5)} Hz: ${pretty(mid.gainDb,4)} dB, ${pretty(mid.phaseDegrees,4)}°.`));
    }
  }
  for(const e of [scope,start,stop])e.addEventListener('change',describe);
  run.addEventListener('click',()=>{
    try{
      const state=getState();
      cached=sweepBench(state,scope.value,{startHz:start.valueAsNumber,stopHz:stop.valueAsNumber});
      snapshot=circuitKey(state);snapshotLabel=scope.value;
      paint(cached);exporter.hidden=false;enlarge.hidden=!output.childElementCount;disable();describe();
      if(output.childElementCount){
        output.focus({preventScroll:true});
        output.scrollIntoView({block:'nearest',inline:'nearest'});
      }
    }catch(error){setStatus(error.message);}
  });
  exporter.addEventListener('click',()=>{
    if(!cached)return;
    const url=URL.createObjectURL(new Blob([sweepCSV(cached)],{type:'text/csv;charset=utf-8'}));
    const link=make('a');link.href=url;link.download='Galvani-'+cached.scopeID+'-sweep.csv';
    document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),500);
  });
  return {render(state,view){
    const scopes=state.components.filter(p=>p.type==='scope').map(p=>p.id);
    host.hidden=!scopes.length;
    if(!scopes.length){details.open=false;return;}
    if(!init){ranges(state.frequency);init=true;}
    const sig=scopes.join('\u0000');
    if(signatures!==sig){
      const old=scope.value;scope.replaceChildren();
      for(const id of scopes){const opt=make('option','',id);opt.value=id;scope.append(opt);}
      if(scopes.includes(old))scope.value=old;else if(scopes.includes(view?.selectedId))scope.value=view.selectedId;
      signatures=sig;
    }
    disable();describe();
  }};
}
