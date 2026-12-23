/* Repeatable scalar experiments on a detached copy of the actual bench. */
import {listParameters29,listTraces29,prepareSweep29,SWEEP_LIMITS_29} from './sweep29-engine.mjs';
import {sweepSVG29} from './sweep29-chart.mjs';
import {sweepCSV29,sweepJSON29,parseSweepJSON29,SWEEP_ARCHIVE_LIMIT} from './sweep29-export.mjs';

import {GALVANI_BUILD} from './notebook26-data.mjs';

const {minPoints:COUNT_MIN,maxPoints:COUNT_MAX,maxTraces:TRACE_MAX}=SWEEP_LIMITS_29;
const el=(parent,tag,text,cls)=>{
  const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;parent?.append(e);return e;
};
const button=(parent,text,act,cls)=>{
  const b=el(parent,'button',text,cls);b.type='button';if(act)b.addEventListener('click',act);return b;
};
const fmt=n=>Number.isFinite(n)?String(Number(n.toPrecision(8))).replace(/^-/,'−'):'—';
const inputValue=n=>String(Number(n.toPrecision(12)));
const scalar=input=>{const v=input.value.trim();return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(v)?Number(v):NaN;};
const boardKey=s=>JSON.stringify([s.name,s.layout,s.mode,s.frequency,s.components,s.wires,s.motorRun]);
const runKey=(b,c)=>JSON.stringify([boardKey(b),c.parameterKey,c.traceKeys,c.start,c.stop,c.count,c.spacing]);
const reasonText=v=>({
  'floating-reference':'No shared reference','unenergized':'No energized path','unpatched':'Patch both inputs',
  'overrange':'Over range','error':'Solver error','open':'Open circuit','missing':'Missing reading'
})[v]||v;
function sendLocal(filename,type,text){
  const url=URL.createObjectURL(new Blob([text],{type})),a=el(document.body,'a');a.href=url;a.download=filename;
  a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),3000);
}
function spanRange(parameter){
  const {key,min,max,value:v}=parameter;
  if(key==='frequency'){
    const lo=Math.max(min,v/10),hi=Math.min(max,v*10);
    return lo<hi?[lo,hi,'log']:[min,max,'log'];
  }
  const half=Math.abs(v)/2||Math.min(1,(max-min)/4);
  let lo=Math.max(min,v-half),hi=Math.min(max,key.endsWith('.voltage')&&v>0?v:v+half);
  if(!(lo<hi)){lo=Math.max(min,v-half);hi=Math.min(max,v+half);}
  if(!(lo<hi)){lo=min;hi=max;}
  return [lo,hi,'linear'];
}
function pickParameter(parameters,traces){
  return (traces.some(t=>t.key==='sum-watts')&&parameters.find(p=>p.key.endsWith('.voltage'))?.key)
    ||parameters.find(p=>p.key==='frequency')?.key||parameters[0]?.key||'';
}
function pickTrace(traces){return traces.find(t=>t.key==='sum-watts')?.key||traces[0]?.key;}
function good(r){return r?.status==='ok'&&Number.isFinite(r.value);}

export function mountSweep29({getState,getSnapshot=getState,download=sendLocal}={}){
  let anchor=null,parameters=[],traces=[],activeJob=null,result=null,resultKey='',lastBoard=null,viewConfig=null,
    traceInputs=new Map(),archive=false,chartEpoch=0;
  const d=el(document.body,'dialog',null,'sweep29');d.id='g29-sweep-dialog';
  d.setAttribute('aria-labelledby','g29-heading');
  const header=el(d,'header',null,'g29-header');
  const heading=el(header,'h2','Parameter sweep');heading.id='g29-heading';heading.tabIndex=-1;
  button(header,'Close',()=>d.close(),'g29-close').setAttribute('aria-label','Close parameter sweep');
  const grid=el(d,'div',null,'g29-grid');
  const form=el(grid,'form',null,'g29-setup');form.noValidate=true;form.setAttribute('aria-label','Sweep setup');
  const setupTitle=el(form,'div',null,'g29-setup-head');
  el(setupTitle,'h3','Setup');
  const modeTag=el(setupTitle,'span','','g29-mode');

  const controls=el(form,'fieldset',null,'g29-controls');
  el(controls,'legend','Sweep settings','gs-sr');
  function field(parent,tag,id,label){
    const l=el(parent,'label',null,'g29-field'),name=el(l,'span',label);
    const box=el(l,tag);box.id=id;
    return {name,box};
  }
  const parameter=field(controls,'select','g29-parameter','Parameter').box;
  const ranges=el(controls,'div',null,'g29-range');
  const first=field(ranges,'input','g29-start','Start'),last=field(ranges,'input','g29-stop','Stop');
  for(const {box} of [first,last]){box.type='text';box.autocomplete='off';box.spellcheck=false;box.required=true;}
  const opts=el(controls,'div',null,'g29-range');
  const count=field(opts,'input','g29-count','Points').box;
  count.type='number';count.min=String(COUNT_MIN);count.max=String(COUNT_MAX);count.step='1';count.inputMode='numeric';count.value='13';count.required=true;
  const spacing=field(opts,'select','g29-spacing','Spacing').box;
  spacing.append(new Option('Linear','linear'),new Option('Logarithmic','log'));
  const traceWrap=el(controls,'div',null,'g29-traces');
  const traceHead=el(traceWrap,'div',null,'g29-trace-head');
  const traceHeading=el(traceHead,'h4','Traces');traceHeading.id='g29-trace-label';
  const clearTraces=button(traceHead,'Clear',()=>{
    for(const box of traceInputs.values())box.checked=false;
    changed();traceInputs.values().next().value?.focus();
  },'g29-clear');
  clearTraces.setAttribute('aria-label','Clear trace selection');
  const traceHint=el(traceWrap,'p',null,'g29-muted');traceHint.hidden=true;traceHint.id='g29-trace-hint';
  const traceList=el(traceWrap,'div',null,'g29-trace-list');
  traceList.setAttribute('role','group');traceList.setAttribute('aria-labelledby',traceHeading.id);
  const actions=el(form,'div',null,'g29-actions');
  const run=button(actions,'Run sweep',null,'g29-primary');run.type='submit';
  const cancel=button(actions,'Cancel sweep',()=>cancelJob(true));cancel.hidden=true;
  const progress=el(form,'progress',null,'g29-progress');progress.id='g29-progress';progress.hidden=true;progress.setAttribute('aria-label','Sweep progress');
  const status=el(form,'p','','g29-status');status.id='g29-status';status.setAttribute('role','status');status.setAttribute('aria-atomic','true');

  const results=el(grid,'section',null,'g29-results');results.setAttribute('aria-labelledby','g29-results-heading');
  const resultHead=el(results,'div',null,'g29-result-head');
  const resultTitle=el(resultHead,'h3','Results');resultTitle.id='g29-results-heading';resultTitle.tabIndex=-1;
  const fileInput=el(resultHead,'input');fileInput.type='file';fileInput.accept='.json,application/json';fileInput.hidden=true;
  const openFile=button(resultHead,'Open experiment…',()=>fileInput.click());
  const empty=el(results,'p','No results','g29-empty g29-muted');

  const output=el(results,'div',null,'g29-result');output.id='g29-result';output.hidden=true;
  const source=el(output,'p','','g29-source');
  const resultState=el(output,'p','','g29-stale');resultState.hidden=true;
  const summary=el(output,'p','','g29-summary');summary.hidden=true;
  const stage=el(output,'div',null,'g29-stage');stage.setAttribute('role','region');stage.setAttribute('aria-label','Sweep plot');stage.tabIndex=0;
  const cursorBox=el(output,'div',null,'g29-cursor');
  const cursorLabel=field(cursorBox,'input','g29-cursor','Sample cursor').box;
  cursorLabel.type='range';cursorLabel.min='0';cursorLabel.step='1';
  const readout=el(cursorBox,'p','','g29-sample');readout.id='g29-sample';
  const details=el(output,'details',null,'g29-samples');
  el(details,'summary','Sample table');
  const tableWrap=el(details,'div',null,'g29-table-wrap');tableWrap.tabIndex=0;
  tableWrap.setAttribute('role','region');tableWrap.setAttribute('aria-label','Sample table scroll area');
  const table=el(tableWrap,'table');table.id='g29-table';
  const exports=el(output,'div',null,'g29-actions g29-exports');
  exports.setAttribute('role','group');exports.setAttribute('aria-label','Download experiment results');
  const safeStem=r=>'Galvani-sweep-'+(String(r.parameter.key).replace(/[^A-Za-z0-9._-]/g,'-').slice(0,64)||'parameter');
  function save(ext,mime,encode){
    if(!result)return;
    try{download(safeStem(result)+ext,mime,encode(result));}catch(err){message(err.message||'Unable to download this result.',true);}
  }
  button(exports,'Download CSV',()=>save('.csv','text/csv;charset=utf-8',sweepCSV29));
  button(exports,'Download SVG',()=>save('.svg','image/svg+xml',sweepSVG29));
  button(exports,'Download experiment JSON',()=>save('.galvani-sweep.json','application/json',sweepJSON29));

  function message(text='',error=false){status.dataset.error=String(error);if(status.textContent!==text)status.textContent=text;}
  function selectedKeys(){return traces.filter(t=>traceInputs.get(t.key)?.checked).map(t=>t.key);}
  function config(){
    return {parameterKey:parameter.value,traceKeys:selectedKeys(),start:scalar(first.box),
      stop:scalar(last.box),count:count.valueAsNumber,spacing:spacing.value};
  }
  function updateAvailability(){
    const selected=selectedKeys();
    const unit=traces.find(t=>t.key===selected[0])?.unit;
    for(const t of traces){
      const b=traceInputs.get(t.key);
      b.disabled=!b.checked&&((unit!=null&&t.unit!==unit)||selected.length>=TRACE_MAX);
    }
    run.disabled=!!activeJob||!parameter.value||!selected.length;
    clearTraces.hidden=!traces.length;
    clearTraces.disabled=!selected.length;
    traceHint.textContent=!traces.length?'Add a meter or oscilloscope to the bench.':!selected.length?'Select a trace.':'';
    traceHint.hidden=!traceHint.textContent;
    if(traceHint.hidden)traceList.removeAttribute('aria-describedby');
    else traceList.setAttribute('aria-describedby',traceHint.id);
    traceList.hidden=!traces.length;
  }
  function setBounds(useDefault=false){
    const spec=parameters.find(p=>p.key===parameter.value);
    for(const [el,label] of [[first,'Start'],[last,'Stop']]){
      el.name.textContent=label+(spec?.unit?' ('+spec.unit+')':'');
      el.box.disabled=!spec;
      if(spec){el.box.min=String(spec.min);el.box.max=String(spec.max);}
    }
    if(useDefault&&spec){
      const [a,b,k]=spanRange(spec);
      first.box.value=inputValue(a);last.box.value=inputValue(b);spacing.value=k;
    }
  }
  function refresh(b){
    const key=boardKey(b),sameBench=key===lastBoard;
    parameters=listParameters29(b);const available=listTraces29(b);
    // A signed sum is both the expected lab observable and first among its meters.
    traces=[...available].sort((a,b)=>Number(b.key==='sum-watts')-Number(a.key==='sum-watts'));
    const previous=parameter.value,keep=parameters.some(p=>p.key===previous)?previous:null;
    parameter.replaceChildren(...parameters.map(o=>new Option(o.label,o.key)));
    parameter.value=keep||pickParameter(parameters,traces);
    const previousKeys=selectedKeysFromNodes();
    traceInputs=new Map();
    traceList.replaceChildren();
    const chosen=traces.filter(t=>previousKeys.includes(t.key)).map(t=>t.key);
    if(!chosen.length&&traces.length&&(!sameBench||previousKeys.length))chosen.push(pickTrace(traces));
    for(const t of traces){
      const label=el(traceList,'label',null,'g29-trace');
      const box=el(label,'input');box.type='checkbox';box.dataset.traceKey=t.key;box.checked=chosen.includes(t.key);
      traceInputs.set(t.key,box);
      const title=el(label,'span',t.label);
      if(t.key==='sum-watts')title.title='Adds both wattmeter readings, including negative readings.';
      el(label,'span',t.unit,'g29-trace-unit');
      box.addEventListener('change',changed);
    }
    setBounds(!keep||!sameBench);
    modeTag.textContent=b.mode==='ac'?'AC steady state':'DC operating point';
    updateAvailability();
    if(!parameters.length||!traces.length){
      message(!parameters.length?'Add an adjustable component or open an example.':'');
    }else message('');
    lastBoard=key;
  }
  function selectedKeysFromNodes(){return [...traceInputs].filter(([,e])=>e.checked).map(([k])=>k);}
  function clearInvalid(){for(const e of [parameter,first.box,last.box,count]){
    e.removeAttribute('aria-invalid');e.removeAttribute('aria-describedby');
  }}
  function changed(){
    clearInvalid();
    if(!activeJob&&status.dataset.error==='true')message('');
    updateAvailability();markResult();
  }
  function markResult(){
    if(!result)return;
    const stale=!archive&&resultKey!==runKey(getState(),config());
    resultState.textContent=archive?'Saved experiment':stale?'Run sweep to update results.':'';
    resultState.dataset.saved=String(archive);
    resultState.hidden=!resultState.textContent;
  }
  parameter.addEventListener('change',()=>{setBounds(true);changed();});
  for(const b of [first.box,last.box,count,spacing]) b.addEventListener(b===spacing?'change':'input',changed);
  function rejectBad(text,input){
    message(text,true);
    if(input){input.setAttribute('aria-invalid','true');input.setAttribute('aria-describedby',status.id);input.focus();}
    return null;
  }
  function validate(){
    clearInvalid();
    const c=config(),s=parameters.find(p=>p.key===c.parameterKey);
    if(!s)return rejectBad('Choose a sweep parameter.',parameter);
    const rule=' from '+fmt(s.min)+' to '+fmt(s.max)+(s.unit?' '+s.unit:'')+'.';
    if(!Number.isFinite(c.start)||c.start<s.min||c.start>s.max)return rejectBad('Enter a start value'+rule,first.box);
    if(!Number.isFinite(c.stop)||c.stop<s.min||c.stop>s.max)return rejectBad('Enter a stop value'+rule,last.box);
    if(!(c.stop>c.start))return rejectBad('Stop must be greater than start.',last.box);
    if(!Number.isInteger(c.count)||c.count<COUNT_MIN||c.count>COUNT_MAX)return rejectBad('Use '+COUNT_MIN+' to '+COUNT_MAX+' points.',count);
    if(c.spacing==='log'&&!(c.start>0))return rejectBad('Enter a start value above 0 for logarithmic spacing.',first.box);
    if(!c.traceKeys.length)return rejectBad('Select at least one trace.');
    return c;
  }

  function busy(on){
    controls.disabled=on;progress.hidden=!on;cancel.hidden=!on;fileInput.disabled=openFile.disabled=on;updateAvailability();
  }
  function cancelJob(notify){
    const job=activeJob;
    if(!job)return;
    activeJob=null;
    try{job.iter?.return?.();}catch{}
    const refocus=d.open&&document.activeElement===cancel;
    busy(false);
    if(notify){message('Sweep canceled.');markResult();}
    if(refocus)run.focus();
  }
  function paintCursor(){
    if(!result)return;
    const index=cursorLabel.valueAsNumber,p=result.points[index];
    if(!p)return;
    const parts=result.traces.map((t,i)=>t.label+': '+(good(p.readings[i])?fmt(p.readings[i].value)+' '+t.unit:(reasonText(p.readings[i]?.reason)||'Unresolved')));
    const label='Sample '+(index+1)+' of '+result.points.length;
    const x=fmt(p.x)+(result.parameter.unit?' '+result.parameter.unit:'');
    cursorLabel.setAttribute('aria-valuetext',[label,x,...parts].join('. '));
    readout.replaceChildren(...[label,x,...parts].map(value=>el(null,'span',value)));
    const epoch=++chartEpoch;
    requestAnimationFrame(()=>{if(epoch===chartEpoch&&result)stage.innerHTML=sweepSVG29(result,{cursor:index,embedded:true});});
  }
  cursorLabel.addEventListener('input',paintCursor);
  function renderTable(){
    if(!result||!details.open||table.childElementCount)return;
    el(table,'caption','Sweep samples and solver status','gs-sr');
    const head=el(el(table,'thead'),'tr'),x=el(head,'th',result.parameter.label+(result.parameter.unit?' ('+result.parameter.unit+')':''));
    x.scope='col';
    for(const t of result.traces)el(head,'th',t.label+(t.unit?' ('+t.unit+')':'')).scope='col';
    const tbody=el(table,'tbody');
    for(const p of result.points){
      const row=el(tbody,'tr');el(row,'th',fmt(p.x)).scope='row';
      for(const read of p.readings){
        const cell=el(row,'td',good(read)?fmt(read.value):'—',good(read)?'':'g29-gap');
        if(!good(read))el(cell,'span',reasonText(read?.reason)||reasonText(read?.status)||'Unresolved');
      }
    }
  }
  details.addEventListener('toggle',renderTable);
  function showResult(value,saved){
    result=value;archive=saved;
    empty.hidden=true;output.hidden=false;
    const b=value.board,points=value.points;
    const valid=points.reduce((sum,p)=>sum+p.readings.filter(good).length,0);
    const total=points.length*value.traces.length;
    source.textContent=[b.name,b.mode==='ac'?'AC':'DC',saved?(value.build?'Galvani '+value.build:'Build unknown'):null,
      saved&&value.createdAt?value.createdAt.replace('T',' ').replace(/\.\d+Z$/,' UTC'):null].filter(Boolean).join(' · ');
    const missing=total-valid;
    summary.hidden=!missing;
    summary.textContent=missing?`${missing} ${missing===1?'reading':'readings'} missing. See Sample table.`:'';
    cursorLabel.max=String(points.length-1);cursorLabel.value='0';
    table.replaceChildren();
    paintCursor();renderTable();markResult();
  }
  function failJob(err){
    const focus=d.open&&document.activeElement===cancel;
    cancelJob(false);message(err?.message||'Sweep did not complete.',true);markResult();
    if(focus)run.focus();
  }
  function focusResults(){
    resultTitle.focus({preventScroll:true});
    resultTitle.scrollIntoView({block:matchMedia('(max-width: 770px)').matches?'start':'nearest',behavior:'instant'});
  }
  function step(job){
    if(activeJob!==job)return;
    try{
      const deadline=performance.now()+8;
      let n=0;
      do{
        const next=job.iter.next();
        if(next.done){
          if(job.points.length!==job.config.count)throw Error('The sweep ended before it reached the requested number of points.');
          const takeFocus=document.activeElement===cancel;
          activeJob=null;busy(false);
          resultKey=job.key;
          showResult({parameter:job.parameter,traces:job.traces,config:job.config,points:job.points,board:job.board,
            createdAt:new Date().toISOString(),build:GALVANI_BUILD},false);
          message(takeFocus?'':job.points.length+' samples ready.');
          if(takeFocus)focusResults();
          return;
        }
        job.points.push(next.value);n++;
      }while(n<8&&performance.now()<deadline);
      progress.value=job.points.length;
      setTimeout(()=>step(job),0);
    }catch(err){failJob(err);}
  }
  form.addEventListener('submit',e=>{
    e.preventDefault();if(activeJob)return;
    const c=validate();if(!c)return;
    try{
      const requestedBoard=getState(),snapshot=getSnapshot();
      const prepared=prepareSweep29(snapshot,c);
      const job={...prepared,iter:prepared.points[Symbol.iterator](),points:[],key:runKey(requestedBoard,c)};
      activeJob=job;progress.max=c.count;progress.value=0;
      busy(true);message('Running…');cancel.focus({preventScroll:true});
      // A yield before the first solves lets the running UI and Cancel render.
      setTimeout(()=>step(job),0);
    }catch(err){failJob(err);}
  });
  let archiveEpoch=0;
  fileInput.addEventListener('change',async()=>{
    const f=fileInput.files?.[0];fileInput.value='';
    if(!f||activeJob)return;
    const thisOpen=++archiveEpoch;
    try{
      if(f.size>SWEEP_ARCHIVE_LIMIT)throw Error('This experiment file is too large.');
      const data=parseSweepJSON29(await f.text());
      if(thisOpen!==archiveEpoch||!d.open||activeJob)return;
      showResult(data,true);message();
      focusResults();
    }catch(err){if(thisOpen===archiveEpoch&&d.open){
      message(err.message||'Unable to read this experiment.',true);
      status.scrollIntoView({block:'nearest'});
    }}
  });
  d.addEventListener('close',()=>{
    archiveEpoch++;cancelJob(false);
    if(anchor?.isConnected)anchor.focus({preventScroll:true});
  });
  return {open(from){
    if(d.open)return;
    anchor=from;
    refresh(getState());markResult();
    d.showModal();heading.focus({preventScroll:true});d.scrollTop=0;
  }};
}
