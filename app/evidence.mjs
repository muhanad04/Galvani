import {askTo} from './ask.mjs';
/** A session log of actual readings, independent of board persistence. */
import {CAPTURE_LIMIT,benchRevisionKey,captureObservation,newRunID,readingKey,readingProducer,sameRun} from './notebook26-data.mjs';
export {CAPTURE_LIMIT};
const INSTRUMENT=new Set(['voltmeter','ammeter','scope','wattmeter']);
const DEBUG_NUMBER=x=>typeof x==='number'&&Number.isFinite(x);
const txt=(t,s)=>{if(t.textContent!==s)t.textContent=s};
const element=(tag,name,parent,label)=>{
  const e=document.createElement(tag);
  if(name)e.className=name;
  if(label!=null)e.textContent=label;
  parent?.append(e);return e
};
const useful=r=>r?.status==='ok'&&DEBUG_NUMBER(r.value);
export function rowsFromReading(state,result){
  if(!state.power||result.status!=='ready')return [];
  const rows=[];
  for(const part of state.components){
    if(!INSTRUMENT.has(part.type))continue;
    const meter=result.readings?.[part.id];
    if(part.type==='wattmeter'){
      if(!useful(meter))continue;
      const fields=[['P',meter.value,'W']];
      if(state.mode==='ac')fields.push(['Q',meter.reactive,'var'],['S',meter.apparent,'VA'],['PF',meter.powerFactor,'']);
      for(const [channel,value,unit] of fields)if(DEBUG_NUMBER(value)){
        rows.push({instrument:part.id,channel,value,unit,phase:null,mode:state.mode==='ac'?'AC power':'DC',frequency:state.mode==='ac'?state.frequency:null,inputResistance:null});
      }
      continue;
    }
    const mode=state.mode==='ac'?'AC RMS':'DC';
    const resistance=part.type==='voltmeter'&&part.params?.loaded?part.params.inputResistance:null;
    const channels=part.type==='scope'?[['A',meter?.channels?.A],['B',meter?.channels?.B]]:[['',meter]];
    for(const [channel,m]of channels){
      if(!useful(m))continue;
      rows.push({instrument:part.id,channel,value:m.value,unit:m.unit,phase:state.mode==='ac'&&m.value!==0&&DEBUG_NUMBER(m.phase)?m.phase:null,mode,
        frequency:state.mode==='ac'?state.frequency:null,inputResistance:DEBUG_NUMBER(resistance)?resistance:null});
    }
  }
  return rows;
}
const csvCell=value=>{
  if(value===null||value===undefined)return '';
  if(typeof value==='number')return String(value);
  let text=String(value);
  if(/^\s*[=+\-@]/.test(text))text="'"+text;
  return '"'+text.replaceAll('"','""')+'"';
};
export function evidenceCSV(samples){
  const header='capture,bench,instrument,channel,mode,frequency_Hz,value_SI,unit,phase_deg,input_resistance_ohm';
  return [header,...samples.flatMap(s=>s.rows.map(r=>[s.n,s.name,r.instrument,r.channel,r.mode,r.frequency,r.value,r.unit,r.phase,r.inputResistance].map(csvCell).join(',')))].join('\r\n')+'\r\n';
}
/** Match changed readings only when the previous sample used the same
 * acquisition run, signal convention, and physical probe binding. Loading can itself change. */
export function compareReadings(before,after){
  if(!sameRun(before,after))return [];
  const key=readingKey;
  const previous=new Map(before.rows.map(r=>[key(r),r]));
  return after.rows.flatMap(r=>{
    const a=previous.get(key(r));
    return a&&DEBUG_NUMBER(r.value-a.value)?[{...r,delta:r.value-a.value}]:[];
  });
}
const seriesKey=readingKey;
export function evidenceTrends(samples){
  const last=samples.at(-1);if(!last)return [];
  return last.rows.map(r=>{
    const key=seriesKey(r),points=samples.filter(s=>sameRun(s,last)).flatMap(s=>{
      const match=s.rows.find(row=>seriesKey(row)===key);
      return match?[{capture:s.n,value:match.value}]:[];
    });
    return {key,reading:r,points};
  }).filter(series=>series.points.length>1);
}
function meterValue(v,unit){
  let magnitude=Math.abs(v);
  const ps=[[1e9,'G'],[1e6,'M'],[1e3,'k'],[1,''],[1e-3,'m'],[1e-6,'µ'],[1e-9,'n'],[1e-12,'p']];
  if(!unit)return Number(v.toPrecision(4)).toString().replace('-','−');
  if(v===0)return '0 '+unit;
  let idx=ps.findIndex(([scale])=>magnitude>=scale);if(idx<0)idx=ps.length-1;
  let [scale,prefix]=ps[idx];
  if(idx>0&&Math.abs(Number((v/scale).toPrecision(4)))>=1000)[scale,prefix]=ps[idx-1];
  return Number((v/scale).toPrecision(4)).toString().replace('-','−')+' '+prefix+unit;
}
export function mountEvidence(host){
  const details=element('details','be-panel',host);
  element('summary','be-heading',details,'Measurement log');
  const panel=element('div','be-body',details);
  const buttons=element('div','be-buttons',panel);
  const add=element('button','be-primary',buttons,'Record readings');add.type='button';add.dataset.captureReading='';
  const download=element('button','be-secondary',buttons,'Export CSV');download.type='button';download.dataset.exportEvidence='';
  const remove=element('button','be-secondary be-clear',buttons,'Clear log');remove.type='button';
  const blocked=element('p','be-status',panel);
  const summary=element('p','be-status',panel);summary.setAttribute('role','status');
  const table=element('table','be-table',panel);
  const cap=element('caption','be-sr',table,'Most recent captured readings');
  const row=element('tr','',element('thead','',table));
  for(const col of ['Instrument','Reading'])element('th','',row,col).scope='col';
  const deltaHead=element('th','',row,'Change');deltaHead.scope='col';deltaHead.hidden=true;
  const body=element('tbody','',table);
  const trendBox=element('details','be-trend',panel);trendBox.hidden=true;
  element('summary','',trendBox,'Plot captured readings');
  const trendLabel=element('label','be-note',trendBox,'Series');
  const pick=element('select','be-series',trendLabel);
  const chartArea=element('div','be-chart',trendBox);
  let current=[], producer=null, board=null, samples=[],n=0,run=newRunID(),revisions=new Map(),readingStatus;
  const startRun=()=>{run=newRunID();revisions=new Map()};
  function updateButtons(){
    const limit=n>=CAPTURE_LIMIT;
    add.disabled=!current.length||limit;
    add.title=limit?'Capture limit reached. Save the notebook before clearing the log.':
      !board?.power?'Turn on bench power.':
      !board.components.some(p=>INSTRUMENT.has(p.type))?'Add a meter or scope.':
      readingStatus!=='ready'?'Check the circuit connections.':
      !current.length?'Check the meter or scope connections.':'';
    txt(blocked,add.title);
    download.disabled=remove.disabled=!samples.length;
    table.hidden=!samples.length;
  }
  function updateTable(){
    body.replaceChildren();
    const last=samples.at(-1);
    const changes=compareReadings(samples.at(-2),last);
    const changeByKey=new Map(changes.map(r=>[r.instrument+'\u0000'+r.channel,r]));
    deltaHead.hidden=changes.length===0;
    if(last){
      txt(cap,'Most recent readings from capture '+last.n+(changes.length?', change from previous matching capture':''));
      for(const r of last.rows){
        const tr=element('tr','',body);element('td','',tr,r.instrument+(r.channel?' '+r.channel:''));
        element('td','',tr,meterValue(r.value,r.unit)+(r.mode==='AC RMS'?' RMS':''));
        if(changes.length){
          const c=changeByKey.get(r.instrument+'\u0000'+r.channel);
          element('td','',tr,c?(c.delta>0?'+':'')+meterValue(c.delta,c.unit):'—');
        }
      }
    }
    renderTrendControls();
    updateButtons();
  }
  function renderTrendControls(){
    const series=evidenceTrends(samples),old=pick.value;
    trendBox.hidden=!series.length;if(!series.length){trendBox.open=false;chartArea.replaceChildren();return}
    pick.replaceChildren(...series.map(({key,reading:r})=>{
      const option=element('option','',null,r.instrument+(r.channel?' '+r.channel:'')+(r.unit?' ('+r.unit+')':''));
      option.value=key;return option;
    }));
    if(series.some(s=>s.key===old))pick.value=old;
    if(trendBox.open)redrawTrend();
  }
  function redrawTrend(){
    const series=evidenceTrends(samples).find(s=>s.key===pick.value);
    chartArea.replaceChildren();if(!series)return;
    const {points,reading:r}=series,W=280,H=122,L=62,R=269,T=13,B=95;
    const vs=points.map(p=>p.value);let min=Math.min(...vs),max=Math.max(...vs);
    const pad=Math.max((max-min)*.1,Math.max(Math.abs(min),Math.abs(max),1e-9)*1e-6);
    min-=pad;max+=pad;
    const x=i=>L+(R-L)*(i-points[0].capture)/(points.at(-1).capture-points[0].capture);
    const y=v=>B-(B-T)*(v-min)/(max-min);
    const NS='http://www.w3.org/2000/svg';
    const add=(tag,parent,attrs,content)=>{
      const node=document.createElementNS(NS,tag);
      for(const [k,v] of Object.entries(attrs))node.setAttribute(k,v);
      if(content)node.textContent=content;parent?.append(node);return node;
    };
    const target=add('svg',chartArea,{viewBox:`0 0 ${W} ${H}`,role:'img','aria-label':r.instrument+' '+r.channel+' plotted by capture number. '+meterValue(points[0].value,r.unit)+' to '+meterValue(points.at(-1).value,r.unit)+'.'});
    for(const value of [min,(min+max)/2,max]){
      const yy=y(value);
      add('line',target,{x1:L,x2:R,y1:yy,y2:yy,class:'be-axis'});
      add('text',target,{x:L-4,y:yy+3,'text-anchor':'end'},meterValue(value,r.unit));
    }
    let path='',previous=null;
    for(const pt of points){
      const xx=x(pt.capture),yy=y(pt.value);
      path+=(previous!==null&&pt.capture===previous+1?' L ':' M ')+xx+' '+yy;
      add('circle',target,{cx:xx,cy:yy,r:2.6,class:'be-dot'});previous=pt.capture;
    }
    add('path',target,{class:'be-series-path',d:path});
    add('text',target,{x:L,y:B+17},'Capture '+points[0].capture);
    add('text',target,{x:R,y:B+17,'text-anchor':'end'},'Capture '+points.at(-1).capture);
  }
  trendBox.addEventListener('toggle',()=>{if(trendBox.open)redrawTrend()});
  pick.addEventListener('change',redrawTrend);
  add.addEventListener('click',()=>{
    if(!current.length||n>=CAPTURE_LIMIT)return;
    const key=benchRevisionKey(board);
    if(!revisions.has(key))revisions.set(key,revisions.size+1);
    samples.push(captureObservation({n:++n,run,revision:revisions.get(key),name:board.name,board,rows:current.map(row=>({...row,producer}))}));
    txt(summary,'Capture '+n+': '+current.length+(current.length===1?' reading':' readings'));
    updateTable();
  });
  download.addEventListener('click',()=>{
    if(!samples.length)return;
    const doc=host.ownerDocument, u=URL.createObjectURL(new Blob([evidenceCSV(samples)],{type:'text/csv;charset=utf-8'}));
    const a=element('a','',doc.body);a.href=u;a.download='galvani-measurements.csv';a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),2000);
  });
  remove.addEventListener('click',async()=>{
    if(!samples.length||!await askTo('Clear readings','Clear all captured readings?','Save the notebook first to keep them.'))return;
    samples=[];n=0;startRun();txt(summary,'Log cleared.');updateTable();
  });
  updateButtons();
  return {
    startRun,
    getCaptures(){return structuredClone(samples)},
    replaceCaptures(incoming){samples=structuredClone(incoming);n=samples.at(-1)?.n??0;startRun();txt(summary,'Opened '+samples.length+(samples.length===1?' capture.':' captures.'));updateTable()},
    render(state,_view,result){board=state;readingStatus=result.status;current=rowsFromReading(state,result);producer=current.length?readingProducer(result):null;updateButtons()}
  };
}
