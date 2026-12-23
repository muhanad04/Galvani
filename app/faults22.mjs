import {askTo} from './ask.mjs';
import { FIXTURES } from './fixtures.mjs';

const part=(id,type,x,y,params={})=>({id,type,x,y,rotation:0,params});
const end=(id,pin)=>({id,pin});
const link=(id,a,p,b,q)=>({id,from:end(a,p),to:end(b,q)});
const divider=()=>FIXTURES.find(f=>f.id==='divider').make();
const fuseBoard=()=>({name:'No current through the load',mode:'dc',frequency:50,power:false,
  components:[
    part('V1','dc-source',130,360,{voltage:12}),part('AM1','ammeter',410,180),
    part('R1','resistor',720,180,{resistance:1000}),part('VM1','voltmeter',710,420),
    part('GND1','ground',430,485),
  ],
  wires:[
    link('W1','V1','p','AM1','p'),link('W2','AM1','n','R1','a'),
    link('W3','R1','a','VM1','p'),link('W4','VM1','n','R1','b'),
    link('W5','R1','b','GND1','g'),link('W6','GND1','g','V1','n'),
  ],
});
const ACTIONS=new Map([
  ['lead','Replace the patch lead'],
  ['fuse','Replace the current meter’s fuse'],
  ['range','Choose a higher voltage range'],
  ['source','Increase the supply voltage'],
]);
export const TROUBLESHOOTING=Object.freeze([
  Object.freeze({id:'divider-zero',title:'Unexpected divider voltage',kind:'lead',target:'W2',instrument:'VM1',
    board:()=>({...divider(),name:'Unexpected divider voltage'}),
    clue:'The two resistors are equal, but the midpoint is not at half the supply voltage.',
    guide:'Measure the supply, then the junction relative to supply return. A 12 V divider with equal resistors should read 6 V. With power off, check the lead between R1 and R2.',
    repair:'W2 is open inside its jacket. Replace it and check for 6 V at VM1.',
    reference:'VM1: approximately 6 V DC after repair.',
  }),
  Object.freeze({id:'no-current',title:'No current through the load',kind:'fuse',target:'AM1',instrument:'AM1',
    board:fuseBoard,
    clue:'The supply is set to 12 V and the load is 1 kΩ. AM1 reads 0 A.',
    guide:'Check the series path. If AM1 and VM1 both read zero with all leads connected, the ammeter may be open.',
    repair:'AM1 has an open fuse. Replace it and check for 12 mA at AM1 and 12 V at VM1.',
    reference:'AM1: approximately 12 mA DC; VM1: approximately 12 V DC after repair.',
  }),
  Object.freeze({id:'unreadable-voltage',title:'Voltmeter shows no value',kind:'range',target:'VM1',instrument:'VM1',limit:2,
    board:()=>({...divider(),name:'Voltmeter shows no value'}),
    clue:'VM1 is across the lower resistor of a 12 V divider. When powered, it shows no numeric reading.',
    guide:'Calculate the midpoint voltage. If VM1 displays OL, compare the expected voltage with the selected 2 V range.',
    repair:'The 6 V reading exceeds the 2 V range. Select the 20 V range, then check VM1.',
    reference:'VM1: approximately 6 V DC on the 20 V range after correction.',
  }),
]);
const EXERCISE_FORMAT='project-galvani-exercise';
export function encodeExercise(problem,practice=false,instructions=''){
  return JSON.stringify({format:EXERCISE_FORMAT,version:1,exercise:problem.id,mode:practice?'practice':'challenge',instructions},null,2)+'\n';
}
export function decodeExercise(input){
  let data;try{data=JSON.parse(input)}catch{return null}
  if(data?.format!==EXERCISE_FORMAT)return null;
  if(data.version!==1||!TROUBLESHOOTING.some(f=>f.id===data.exercise)||
     !['challenge','practice'].includes(data.mode)||
     (data.instructions!==undefined&&(typeof data.instructions!=='string'||data.instructions.length>500)))
    throw Error('Unsupported exercise file. Open a Galvani troubleshooting exercise.');
  return {exercise:data.exercise,mode:data.mode,instructions:data.instructions??''};
}
export const makeFaultBoard=id=>TROUBLESHOOTING.find(c=>c.id===id)?.board()??null;
export function faultSolverState(s,problem,repaired=false,originalLead){
  if(!problem||!s.power)return s;
  if(problem.kind==='lead') {
    // The fault belongs to this original lead, not a replacement that happens
    // to reuse the same ID. The mount restores it after a real re-patch.
    if(repaired&&!originalLead)return s;
    return {...s,wires:s.wires.filter(w=>originalLead?w!==originalLead:w.id!==problem.target)};
  }
  if(!repaired&&problem.kind==='fuse'){
    // Model the blown current path as an open circuit, not as a large
    // arbitrary resistor. Bench coordinates, sockets and label stay unchanged.
    return {...s,components:s.components.map(p=>p.id===problem.target&&p.type==='ammeter'
      ? {...p,type:'voltmeter',params:{loaded:false}}:p)};
  }
  return s;
}
const connected=(s,id,pin)=>s.wires.some(w=>[w.from,w.to].some(e=>e.id===id&&e.pin===pin));
export function decorateFaultResult(s,result,problem,repaired=false){
  if(!s.power||result?.status!=='ready'||!problem)return result;
  const p=s.components.find(p=>p.id===problem.target);
  const meter=result.readings?.[problem.target];
  let reading;
  if(!repaired&&problem.kind==='fuse'&&p?.type==='ammeter'&&meter&&connected(s,p.id,'p')&&connected(s,p.id,'n')){
    reading={...meter,status:'ok',value:0,unit:'A',phase:null};
  }else if(problem.kind==='range'&&p?.type==='voltmeter'&&meter?.status==='ok'){
    const range=repaired?20:problem.limit;
    if(Math.abs(meter.value)>range)reading={...meter,status:'overrange',value:null,phase:null,reason:'OL · '+range+' V range'};
  }
  return reading?{...result,readings:{...result.readings,[p.id]:reading}}:result;
}
const add=(doc,tag,parent,{label,cls}={})=>{
  const el=doc.createElement(tag);if(cls)el.className=cls;if(label!==undefined)el.textContent=label;parent?.append(el);return el;
};
const text=(el,next)=>{if(el.textContent!==next)el.textContent=next};
const clip=(s,max)=>String(s??'').slice(0,max);
const scalar=(value,unit)=>Number(value.toPrecision(6))+' '+unit;
export function observedRows(s,result){
  if(!s.power)return [];
  if(result?.status!=='ready')return ['No solved readings: '+clip(result?.message??'the circuit is not ready.',500)];
  const rows=[];
  for(const component of s.components){
    const r=result.readings?.[component.id];if(!r)continue;
    for(const [channel,measure] of r.channels?Object.entries(r.channels):[['',r]]){
      const label=component.id+(channel?' '+channel:'');
      if(measure.status==='ok'&&Number.isFinite(measure.value))
        rows.push(label+': '+scalar(measure.value,measure.unit)+(measure.rms&&measure.unit!=='W'?' RMS':''));
      else if(measure.status==='overrange')rows.push(label+': OL (over range)');
      else rows.push(label+': no reading');
    }
  }
  return rows.length?rows:['No instrument on the bench.'];
}
export function sessionReport(session){
  const lines=['Project Galvani · Troubleshooting notes','Exercise: '+session.problem.title,'Mode: '+(session.practice?'Practice':'Challenge'),
    'Started: '+session.start,'Repair: '+(session.repaired?'applied':'not applied'),
    '', 'Bench notes',session.notes.trim()||'(No notes.)','','Recorded observations'];
  for(const entry of session.captures)lines.push('',entry.at+' · '+(entry.repaired?'after correction':'before correction'),
    ...entry.rows.map(x=>'  '+x));
  if(!session.captures.length)lines.push('(No observations.)');
  if(session.revealed||session.repaired)lines.push('','Explanation',session.problem.repair);
  return lines.join('\n')+'\n';
}

export function mountTroubleshooting(host,{loadBoard,refresh}){
  const doc=host.ownerDocument;
  const details=add(doc,'details',host,{cls:'gt-panel'});
  add(doc,'summary',details,{cls:'gt-heading',label:'Troubleshooting'});
  const body=add(doc,'div',details,{cls:'gt-body'});
  add(doc,'p',body,{cls:'gt-secondary',label:'Diagnose the simulated fault. Practice mode includes hints.'});
  function select(parent,label,opts){
    const wrap=add(doc,'label',parent,{cls:'gt-field'});
    const caption=add(doc,'span',wrap,{label});
    caption.id='gt-'+label.toLowerCase().replaceAll(' ','-')+'-label';
    const control=add(doc,'select',wrap);control.setAttribute('aria-labelledby',caption.id);
    for(const [id,name] of opts){const o=add(doc,'option',control,{label:name});o.value=id;}
    return control;
  }
  function button(parent,label,fn,primary=false){
    const b=add(doc,'button',parent,{label,cls:primary?'gt-primary':undefined});b.type='button';b.addEventListener('click',fn);return b;
  }
  const pick=select(body,'Exercise',TROUBLESHOOTING.map(f=>[f.id,f.title]));
  const difficulty=select(body,'Mode',[['challenge','Challenge'],['practice','Practice']]);
  const startActions=add(doc,'div',body,{cls:'gt-actions'});
  const start=button(startActions,'Start exercise',()=>begin(),true);
  const sharing=add(doc,'details',body,{cls:'gt-share'});
  add(doc,'summary',sharing,{label:'Share exercise'});
  const sharingBody=add(doc,'div',sharing,{cls:'gt-share-body'});
  const sharedLabel=add(doc,'label',sharingBody,{cls:'gt-field'});
  add(doc,'span',sharedLabel,{label:'Instructions for the recipient (optional)'});
  const sharedInstructions=add(doc,'textarea',sharedLabel);sharedInstructions.rows=2;sharedInstructions.maxLength=500;
  button(sharingBody,'Download exercise',()=>{
    const problem=TROUBLESHOOTING.find(f=>f.id===pick.value);if(!problem)return;
    downloadText(encodeExercise(problem,difficulty.value==='practice',sharedInstructions.value.trim()),'galvani-'+problem.id+'.galvani-exercise.json','application/json');
  });
  const task=add(doc,'div',body,{cls:'gt-task'});task.hidden=true;
  const title=add(doc,'h3',task,{cls:'gt-title'});
  const prompt=add(doc,'p',task);
  const instruction=add(doc,'p',task,{cls:'gt-guidance'});instruction.hidden=true;
  const display=add(doc,'p',task,{cls:'gt-reading'});
  const actions=add(doc,'div',task,{cls:'gt-actions'});
  const help=button(actions,'Show hint',hint);help.hidden=true;
  const reveal=button(actions,'Reveal answer',revealAnswer);
  const hintText=add(doc,'p',task,{cls:'gt-guidance'});hintText.hidden=true;
  const diagnosis=select(task,'Proposed correction',[['','Choose a correction…'],...ACTIONS]);
  const apply=button(task,'Apply correction',repair,true);
  const notesLabel=add(doc,'label',task,{cls:'gt-field'});
  add(doc,'span',notesLabel,{label:'Session notes'});
  const notes=add(doc,'textarea',notesLabel);notes.rows=3;notes.maxLength=4000;
  notes.addEventListener('input',()=>{if(current)current.notes=notes.value});
  const feedback=add(doc,'p',task,{cls:'gt-feedback'});feedback.setAttribute('role','status');
  const toolBar=add(doc,'div',task,{cls:'gt-actions'});
  const capture=button(toolBar,'Record readings',record);
  const count=add(doc,'p',task,{cls:'gt-secondary'});
  const download=button(body,'Export session notes',exportReport);download.hidden=true;
  const persistence=add(doc,'p',body,{cls:'gt-secondary',label:'Board files omit exercise faults and notes. Export session notes to keep your readings.'});
  persistence.hidden=true;
  let current=null,last=null,lastRendered=null;
  const stamp=()=>new Date().toISOString();
  function leadReplaced(s){
    return s.wires.some(w=>{
      if(w===current.originalLead)return false;
      const ends=[w.from,w.to];
      return ends.some(e=>e.id==='R1'&&e.pin==='b')&&ends.some(e=>e.id==='R2'&&e.pin==='a');
    });
  }
  function feedbackFrom(s,result){
    if(!current)return;
    if(current.problem.kind==='lead'&&current.repaired&&!leadReplaced(s)){
      current.repaired=false;
      reveal.hidden=false;help.hidden=!current.practice;
      text(feedback,'Replacement lead disconnected. Reconnect R1 B to R2 A.');
    }
    lastRendered={s,result};
    const row=observedRows(s,result).find(line=>line.startsWith(current.problem.instrument+':'));
    const reading=s.power?(row??'No reading from the selected instrument.'):'Switch bench power on to take readings.';
    text(display,reading);
    capture.disabled=!s.power||current.captures.length>=30;
    text(count,current.captures.length+' / 30 observations recorded');
    diagnosis.disabled=current.repaired;
    apply.disabled=diagnosis.disabled;
    if(current.repaired){help.hidden=true;reveal.hidden=true}
  }
  async function begin(instructions=''){
    const problem=TROUBLESHOOTING.find(f=>f.id===pick.value);
    if(!problem)return;
    const board=problem.board();
    if(await loadBoard(board,'Troubleshooting: '+problem.title+'.')!==true)return false;
    current={problem,start:stamp(),practice:difficulty.value==='practice',notes:'',captures:[],
      repaired:false,revealed:false,originalLead:null};
    last=current;
    task.hidden=false;
    download.hidden=persistence.hidden=false;
    text(title,problem.title);text(prompt,problem.clue);
    text(instruction,instructions);instruction.hidden=!instructions;
    diagnosis.disabled=apply.disabled=false;diagnosis.value='';notes.value='';hintText.hidden=true;
    help.hidden=!current.practice;reveal.hidden=false;
    text(feedback,'');text(start,'Start exercise');
    refresh();
    details.open=true;title.tabIndex=-1;title.focus();return true;
  }
  function hint(){
    if(!current?.practice)return;
    hintText.hidden=false;text(hintText,current.problem.guide);
  }
  async function revealAnswer(){
    if(!current)return;
    if(!current.practice){
      const asked=current;
      if(!await askTo('Show answer','Show the answer?','The session notes will include the explanation.','primary')||current!==asked)return;
    }
    current.revealed=true;hintText.hidden=false;text(hintText,current.problem.repair);
    if(!current.practice)text(feedback,'Answer shown.');
  }
  function repair(){
    if(!current||current.repaired||!lastRendered)return;
    if(!diagnosis.value){text(feedback,'Choose a correction.');return}
    if(lastRendered.s.power){text(feedback,'Turn off bench power before applying the correction.');return}
    if(diagnosis.value!==current.problem.kind){text(feedback,'That correction does not fix the fault. Check your readings and try again.');return}
    const problem=current.problem;
    if((problem.kind==='fuse'||problem.kind==='range')&&!lastRendered.s.components.some(x=>x.id===problem.target&&x.type===(problem.kind==='fuse'?'ammeter':'voltmeter'))){
      text(feedback,'Instrument missing. Add it again or restart the exercise.');return;
    }
    if(problem.kind==='lead'&&!leadReplaced(lastRendered.s)){
      text(feedback,'Reconnect R1 B to R2 A first.');return;
    }
    current.repaired=true;
    text(feedback,'Correction applied. '+problem.reference+' Turn on bench power to check.');
    refresh();
  }
  function record(){
    if(!current||!lastRendered?.s.power||current.captures.length>=30)return;
    const {s,result}=lastRendered;
    const rows=observedRows(s,result);
    current.captures.push({at:stamp(),repaired:current.repaired,rows});
    text(feedback,'Recorded '+rows.length+' observation'+(rows.length===1?'':'s')+'.');
    feedbackFrom(s,result);
  }
  function exportReport(){
    if(last)downloadText(sessionReport(last),'galvani-'+last.problem.id+'-notes.txt');
  }
  function downloadText(content,name,type='text/plain;charset=utf-8'){
    const url=URL.createObjectURL(new Blob([content],{type}));
    const a=add(doc,'a',doc.body);a.href=url;a.download=name;a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
  }
  return {
    clear(){
      current=null;lastRendered=null;task.hidden=true;start.textContent='Start exercise';
      download.hidden=persistence.hidden=!last;
    },
    openExercise(input){
      const x=decodeExercise(input);if(!x)return false;
      pick.value=x.exercise;difficulty.value=x.mode;sharedInstructions.value=x.instructions;begin(x.instructions);return true;
    },
    hasActiveExercise(){return Boolean(current);},
    solverState(s){
      if(current?.problem.kind==='lead'&&!current.originalLead)
        current.originalLead=s.wires.find(w=>w.id===current.problem.target);
      return faultSolverState(s,current?.problem,current?.repaired,current?.originalLead);
    },
    decorateResult(s,r){return decorateFaultResult(s,r,current?.problem,current?.repaired)},
    render(s,_view,r){feedbackFrom(s,r)},
  };
}
