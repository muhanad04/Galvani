import {mountDrawing25} from './drawing25-ui.mjs';
import {mountSweep29} from './sweep29-ui.mjs';
import {mountBenchRecovery,benchShortFeedback} from './bench-recovery26.mjs';
import {BAYS,isRack,bayOf,addRackPart,moveRackPart,toRack,toFree,canFitRack} from './rack24.mjs';
import {mountBayPicker} from './rack-picker24.mjs';
import {openVector24} from './vector24.mjs';
import {mountMenus24} from './menus24.mjs';
import {openSpectrum24} from './spectrum24-ui.mjs';
import {attachSynchroscope24} from './synchroscope24.mjs';
import { CATALOG } from './catalog.mjs';
import { mountBoard } from './board.mjs';
import { mountPalette } from './palette.mjs';
import { mountInstruments,formatMeterValue } from './instruments.mjs';
import { mountSweep } from './sweep.mjs';
import { mountEvidence } from './evidence.mjs';
import { evaluateBench } from './engine.mjs';
import { makeRelayBoard,readRelayBoard } from './relay22-board.mjs';
import { makeMotorBoard,readMotorBoard,isDedicatedMotorBench } from './motor22-board.mjs';
import { mountRelayWorkbench } from './relay22-ui.mjs';
import { mountTroubleshooting } from './faults22.mjs';
import { mountMotorLab } from './motor22.mjs';
import { mountTransient } from './transient23-ui.mjs';
import { mountDiagnostics } from './diagnostics23.mjs';
import { STEP_BOARDS } from './step23-fixtures.mjs';
import { FIXTURES } from './fixtures.mjs';
import {ask} from './ask.mjs';
import {openContextMenu} from './context-menu.mjs';
import { duplicatePart,disconnectPart,makeHistory,makeEmpty,parseState,parseFile,renderFile,addPart,movePart,updatePart,rotatePart,removePart,connectLead,removeLead,disconnectTerminal,checkFrequency } from './model.mjs';

const $=id=>document.getElementById(id);
const ui=Object.fromEntries(['new-project','open-project','save-project','undo','redo','power-toggle','mode-select','frequency-input','exercise-select','project-file','palette','board','inspector','instruments','status','project-name'].map(id=>[id,$(id)]));
const fixtures=[
  ...FIXTURES.filter(x=>typeof x.make==='function'), ...STEP_BOARDS,
  {id:'relay22',label:'Relay clamp comparison',make:makeRelayBoard,description:'Turn on bench power and open Relay capture.'},
  {id:'relay22-wire',label:'Unwired relay circuit',make:()=>makeRelayBoard(false),description:'Wire the supply, coil and switch in series. Patch scope A across the switch.'},
  {id:'motor22',label:'Three-phase induction motor',make:makeMotorBoard,description:'Switch on Bench power, then open Motor bench.'},
  {id:'motor22-wire',label:'Unwired motor circuit',make:()=>makeMotorBoard(false),description:'Connect source A, B and C to their matching motor jacks.'},
];
const start=fixtures.find(x=>/divider/i.test(x.id))??fixtures[0];
const history=makeHistory(toRack(start?parseState(start.make()):makeEmpty()));
let view={selectedId:null,pendingPin:null,placeType:null};
let message='',baseline=renderFile(history.current),result,solverKey='';
let serializedState,serializedFile;
function benchFile(s=state()){
  if(s!==serializedState){serializedFile=renderFile(s);serializedState=s;}
  return serializedFile;
}
const recovery=mountBenchRecovery($('statusbar'),{
  discardAnchor:ui['project-name'],
  onDiscard:()=>reset(parseFile(baseline),'Draft discarded. Bench power is off.')
});
const recovered=recovery.read();
if(recovered){
  history.reset(recovered.state);baseline=renderFile(recovered.baseline);
  recovery.markRecovered();
}
const shortFeedback=benchShortFeedback();
const same=(a,b)=>a&&b&&a.id===b.id&&a.pin===b.pin;
const activeType=el=>el instanceof HTMLElement&&el.closest('input,textarea,select,[contenteditable=true]');
function state(){return history.current}
function displayID(end){return end.id+' '+(CATALOG[state().components.find(c=>c.id===end.id)?.type]?.pins.find(p=>p.id===end.pin)?.label??end.pin)}
function announce(s){message=s}
function sanitize(){
  if(view.selectedId&&!state().components.some(x=>x.id===view.selectedId)&&!state().wires.some(x=>x.id===view.selectedId))view.selectedId=null;
  if(view.pendingPin&&!state().components.some(x=>x.id===view.pendingPin.id))view.pendingPin=null;
}
function updateResult(){
  const s=troubleshooting?.solverState(state())??state(),k=JSON.stringify([s.mode,s.power,s.frequency,s.components.map(({id,type,params})=>({id,type,params})),s.wires]);
  if(k!==solverKey){
    solverKey=k;
    try{result=evaluateBench(s)}
    catch{result={status:'error',message:'Could not solve the circuit. Check the connections.',readings:{}}}
  }
  return troubleshooting?.decorateResult(state(),result)??result;
}
function render(){
  const s=state();
  sanitize();
  const rack=isRack(s),layout=$('g24-layout');
  if(layout)layout.value=rack?'rack':'free';
  $('gs-patch-title').lastChild.textContent=rack?'Equipment rack':'Free bench';
  const occupancy=rack?s.components.length+' / 9 bays':`${s.components.length} module${s.components.length===1?'':'s'}`;
  const leadCount=`${s.wires.length} lead${s.wires.length===1?'':'s'}`;
  if($('g24-occupancy').textContent!==occupancy)$('g24-occupancy').textContent=occupancy;
  if($('gs-lead-count').textContent!==leadCount)$('gs-lead-count').textContent=leadCount;
  const reading=updateResult(), next={...view,readings:reading.readings??{}};
  palette.render(next);
  board.render(s,next);
  meter.render(s,next,reading);
  science?.render(s,next,reading);
  log?.render(s,next,reading);
  troubleshooting?.render(s,next,reading);
  renderLabs(s);
  const short=reading.diagnostic?.code==='shorted-supply'?reading.message:'';
  renderQuick(s,reading,short);
  if(ui['mode-select'].value!==s.mode)ui['mode-select'].value=s.mode;
  const dedicatedMotor=isDedicatedMotorBench(s);
  ui['frequency-input'].disabled=s.mode!=='ac'||dedicatedMotor;
  if(document.activeElement!==ui['frequency-input'])ui['frequency-input'].value=s.frequency;
  if(ui['project-name']&&document.activeElement!==ui['project-name'])ui['project-name'].value=s.name;
  ui['power-toggle'].setAttribute('aria-pressed',String(s.power));
  ui['power-toggle'].title=s.power?'Turn off bench power':'Turn on bench power';
  const stateChip=$('power-state');
  if(stateChip){stateChip.dataset.energized=String(s.power);stateChip.textContent=s.power?'On':'Off';}
  ui.undo.disabled=!history.canUndo;ui.redo.disabled=!history.canRedo;
  // The canvas owns placement/connection prompts; the footer owns notices and solver diagnostics.
  const note=message || (view.pendingPin||view.placeType||!s.power||dedicatedMotor?'':reading.message)||'';
  if(ui.status.hasAttribute('data-status'))ui.status.dataset.status=reading.status;
  const dest=ui.status.querySelector('[data-status-message]')??ui.status;
  shortFeedback(dest,short,note,reading.status==='ready');
  recovery.sync(benchFile(s),baseline);
  const edited=benchFile(s)!==baseline;
  $('bench-edited').hidden=!edited;
  document.title=(edited?'• ':'')+s.name+' · Galvani';
}
function perform(fn){try{fn();render()}catch(e){announce(e.message);render()}}
function set(next){history.set(next)}
function choose(id){
  view.selectedId=id;
  message='';
}
function add(type,x,y,slot){
  let added=null;
  perform(()=>{
    const action=isRack(state())?addRackPart(state(),type,slot,addPart):addPart(state(),type,x,y);set(action.state);added=action.id;
    view={selectedId:action.id,pendingPin:null,placeType:null};
    announce(action.id+' installed.');
  });
  if(added)board.reveal?.(added);return added;
}
function assignSlot(id,slot){perform(()=>{const previous=state(),other=bayOf(previous,slot);const next=moveRackPart(previous,id,slot);
 if(next===previous)return;set(next);choose(id);announce(other?id+' and '+other.id+' swapped bays.':id+' moved to '+BAYS[slot].code+'.');});}
function setLayout(layout){
 perform(()=>{const s=state(),r=layout==='rack';if(r===isRack(s))return;
 set(r?toRack(s):toFree(s));view={selectedId:view.selectedId,pendingPin:null,placeType:null};announce(r?'3 × 3 rack.':'Free bench.');});board.fit();
}
const picker=mountBayPicker((type,slot)=>add(type,undefined,undefined,slot));
function place(x,y){if(view.placeType)add(view.placeType,x,y)}
function arm(type){
  perform(()=>{if(!CATALOG[type])return;view={selectedId:null,pendingPin:null,placeType:view.placeType===type?null:type};message=''});
}
function pin(id,name){
  perform(()=>{
    const selected={id,pin:name};
    if(same(view.pendingPin,selected)){view.pendingPin=null;announce('Connection canceled.');return}
    if(!view.pendingPin){view={selectedId:id,pendingPin:selected,placeType:null};announce('');return;}
    const from=view.pendingPin;
    set(connectLead(state(),from,selected));view={selectedId:id,pendingPin:null,placeType:null};
    announce('Connected '+displayID(from)+' to '+displayID(selected)+'.');
  });
}
function cancel(){perform(()=>{const had=view.pendingPin||view.placeType;view={...view,selectedId:had?view.selectedId:null,pendingPin:null,placeType:null};announce(had?'Canceled.':'')})}
function focusAfterRemoval(part,lead){
  if(part&&board.focusEmptyBay(part.slot))return;
  if(lead&&board.focusJack(lead.from))return;
  board.focusPatchboard();
}
function remove(id,{focusBoard=false}={}){
  const original=state(),lead=original.wires.find(w=>w.id===id);
  const part=lead?null:original.components.find(c=>c.id===id);
  const active=document.activeElement;
  perform(()=>{
    const next=lead?removeLead(original,id):removePart(original,id);
    if(next===original)return;
    set(next);
    if(view.selectedId===id)view.selectedId=null;
    if(view.pendingPin?.id===id)view.pendingPin=null;
    announce((lead?'Lead':'Equipment')+' removed. Undo can restore it.');
  });
  if(state()!==original&&(focusBoard||!active?.isConnected))focusAfterRemoval(part,lead);
}
const board=mountBoard(ui.board,{
  select:id=>perform(()=>choose(id)),place,add,moveSlot:assignSlot,
  addSlot:(type,i)=>add(type,undefined,undefined,i),
  dropRack:(type,i)=>Number.isInteger(i)?add(type,undefined,undefined,i):perform(()=>announce('Drop the module in an empty bay.')),
  pick:(i,anchor)=>{if(!bayOf(state(),i))picker.open(i,anchor);},
  move:(id,x,y)=>perform(()=>{set(movePart(state(),id,x,y));choose(id);announce(id+' moved.')}),
  update:(id,patch)=>perform(()=>{set(updatePart(state(),id,patch));choose(id);announce('')}),
  pin,removeWire:remove,removeComponent:remove,cancel,
});
const palette=mountPalette(ui.palette,{arm,add});
const meter=mountInstruments(ui.inspector,ui.instruments,{
  update:(id,patch)=>perform(()=>{set(updatePart(state(),id,patch));announce('')}),
  moveSlot:assignSlot,
  rotate:id=>perform(()=>{set(rotatePart(state(),id));announce(id+' rotated.')}),
  remove,pin,
  select:id=>perform(()=>{choose(id);board.reveal?.(id)}),
  disconnect:(id,terminal)=>perform(()=>{set(disconnectTerminal(state(),id,terminal));view.pendingPin=null;announce('Leads disconnected from '+displayID({id,pin:terminal})+'.')}),
});
const science=$('analysis')?mountSweep($('analysis'),{getState:state}):null;
const log=$('evidence')?mountEvidence($('evidence')):null;
const troubleshooting=mountTroubleshooting($('troubleshooting'),{
  async loadBoard(s,notice){if(!await confirmReplace())return false;reset(parseState(s),notice);return true;},
  refresh:render,
});
const motor=mountMotorLab($('motor-workbench'),{
  getWiring:()=>readMotorBoard(state()),
  getSettings:()=>state().motorRun,
  setSettings:motorRun=>perform(()=>{set({...state(),motorRun});announce('');}),
});
const relay=mountRelayWorkbench($('relay-workbench'),{onClose:()=>labDialogs.relay.close()});
const labDialogs={relay:$('g22-relay-dialog'),motor:$('g22-motor-dialog'),step:$('g23-step-dialog'),connections:$('g23-connections-dialog')};
let labReturn=null,revealJack=null;
const step=mountTransient($('transient-workbench'),{getState:state});
const diagnostics=mountDiagnostics($('connections-workbench'),{getState:state,onSelect({id,pin}){
  if(!state().components.some(p=>p.id===id))return;
  view={selectedId:id,placeType:null,pendingPin:null};
  announce('Selected '+displayID({id,pin})+'.');
  revealJack={id,pin};render();labDialogs.connections.close();
}});
function relaySetup(){
  const setup=readRelayBoard(state(),{allowOpen:true});
  return setup.ready?{ok:true,...setup}:{ok:false,message:setup.reason};
}
function relayActuate(open){
  const setup=readRelayBoard(state(),{allowOpen:true});
  if(!setup.ready)return;
  const sw=state().components.find(x=>x.id===setup.switchId);
  if(sw?.params.closed===!open)return;
  history.transient(updatePart(state(),setup.switchId,{closed:!open}));
  render();
}
function labSetupView(name,s){
  const kind=name==='relay'?'relay-coil':'induction-motor',box=$('g22-'+name+'-setup');
  const available=s.components.some(p=>p.type===kind);
  const open=$('g22-board-'+name);
  open.hidden=!available;
  const result=name==='relay'?readRelayBoard(s,{allowOpen:true}):readMotorBoard(s);
  const wired=name==='relay'?readRelayBoard(s,{allowOpen:true,allowOff:true}):readMotorBoard(s,{allowOff:true});
  box.hidden=result.ready;
  const setupText=box.querySelector('[data-setup-message]');
  if(setupText.textContent!==result.reason)setupText.textContent=result.reason??'';
  box.querySelector('[data-load-lab]').hidden=available||wired.ready;
  return result;
}
function renderLabs(s){
  labSetupView('relay',s);labSetupView('motor',s);
  $('g23-board-step').hidden=s.mode!=='dc'||!s.components.some(p=>p.type==='scope')||!s.components.some(p=>['capacitor','inductor'].includes(p.type));
  if(labDialogs.motor.open)motor.render();
  if(labDialogs.step.open)step.refresh();
  if(labDialogs.connections.open)diagnostics.refresh();
}
function openLab(name,source){
  const d=labDialogs[name];if(!d||d.open)return;
  labReturn=source;
  d.showModal();
  if(name==='step'||name==='connections'){
    (name==='step'?step:diagnostics).refresh();d.querySelector('h2').focus({preventScroll:true});return;
  }
  const status=labSetupView(name,state());
  if(name==='motor')motor.render({refresh:true});
  if(name==='relay'&&status.ready){
    d.classList.add('g22-ready');
    relay.open({getSetup:relaySetup,onActuate:relayActuate,energized:!!state().components.find(x=>x.id===status.switchId)?.params.closed});
  }
  d.querySelector('h2').focus({preventScroll:true});
}
for(const [name,d] of Object.entries(labDialogs)){
  d.querySelector('[data-lab-close]').addEventListener('click',()=>d.close());
  d.addEventListener('close',()=>{
    if(name==='relay'){d.classList.remove('g22-ready');relay.close();}
    if(revealJack){
      const {id,pin}=revealJack;revealJack=null;
      board.reveal?.(id);
      const jack=[...ui.board.querySelectorAll('.gb-module')].find(m=>m.dataset.componentId===id);
      [...(jack?.querySelectorAll('[data-pin]')??[])].find(j=>j.dataset.pin===pin)?.focus({preventScroll:true});
    }else if(labReturn?.isConnected&&!labReturn.hidden)labReturn.focus({preventScroll:true});
    labReturn=null;
  });
}
document.addEventListener('click',async e=>{
  const lab=e.target.closest('[data-lab]');
  if(lab){openLab(lab.dataset.lab,lab);return;}
  const load=e.target.closest('[data-load-lab]');
  if(load&&await confirmReplace()){
    const kind=load.dataset.loadLab;
    labDialogs[kind].close();
    reset(parseState(kind==='relay'?makeRelayBoard():makeMotorBoard()),'Bench loaded. Turn on Bench power before opening the lab.');
    labReturn=$('g22-board-'+kind);
  }
});
function renderQuick(s,reading,short){
  const bar=$('quick-reading');if(!bar)return;
  const values=[];
  if(s.power&&reading.status==='ready')for(const p of s.components){
    const r=reading.readings?.[p.id];if(!r)continue;
    const channels=r.channels?Object.entries(r.channels):[['',r]];
    for(const [channel,c]of channels){
      if(c?.status==='overrange'){values.push(p.id+' OL');continue;}
      if(c?.status!=='ok'||!Number.isFinite(c.value))continue;
      values.push(p.id+(channel?' '+channel:'')+' '+formatMeterValue(c.value,c.unit)+(c.rms&&p.type!=='wattmeter'?' RMS':''));
    }
  }
  bar.dataset.supplyShort=String(Boolean(short));
  const text=short|| (values.length?values.slice(0,3).join(' · ')+(values.length>3?' · +'+(values.length-3)+' more':''):
    reading.status==='error'?'Circuit not solved':'—');
  if(bar.textContent!==text)bar.textContent=text;
}
function reset(s,notice,imported=false){
  if(!s.layout){s=imported?{...s,layout:'free'}:isRack(state())&&canFitRack(s)?toRack(s):{...s,layout:'free'};}
  if(imported&&!isRack(s))notice+=' Original free-bench placement retained.';
  troubleshooting?.clear();
  relay?.resetCaptures?.();
  step?.reset?.();
  log?.startRun?.();history.reset(s);baseline=benchFile();
  recovery.resetNotice();
  view={selectedId:null,placeType:null,pendingPin:null};announce(notice);render();board.fit?.();
}
async function confirmReplace(){
  if(benchFile()===baseline)return true;
  const answer=await ask({
    title:'Save changes to '+state().name+'?',
    text:'Opening another bench replaces this one.',
    actions:[{id:'save',label:'Save and continue',kind:'primary'},{id:'discard',label:'Don’t save',kind:'danger'}],
  });
  if(answer==='save')save();
  return answer!==null;
}
const option=(value,label)=>new Option(label,value);
const exampleGroups=[['DC circuits',f=>f.make().mode==='dc'],['Transformers',f=>/^xfmr-/.test(f.id)],['AC circuits',f=>!/^ac3-/.test(f.id)],['Three-phase',()=>true]];
const labGroup=f=>/^step23/.test(f.id)?'Step response':/^relay22/.test(f.id)?'Relay':/^motor22/.test(f.id)?'Motor':null;
const grouped=new Map([...exampleGroups.map(([name])=>[name,[]]),['Step response',[]],['Relay',[]],['Motor',[]]]);
for(const f of fixtures)if(f.id!=='empty')grouped.get(labGroup(f)??exampleGroups.find(([,test])=>test(f))[0]).push(f);
ui['exercise-select'].replaceChildren(option('','Select example'),...fixtures.filter(f=>f.id==='empty').map(f=>option(f.id,f.label)),
  ...[...grouped].map(([name,list])=>{const g=document.createElement('optgroup');g.label=name;g.append(...list.map(f=>option(f.id,f.label??f.title)));return g;}));
ui['exercise-select'].addEventListener('change',async e=>{
  const f=fixtures.find(a=>a.id===e.target.value);e.target.value='';
  if(f&&await confirmReplace())perform(()=>reset(parseState(f.make()),f.description??'Example loaded.'));
});
ui['new-project'].addEventListener('click',async()=>{if(await confirmReplace())reset(makeEmpty(),'Choose a module from Equipment.')});
ui['open-project'].addEventListener('click',()=>ui['project-file'].click());
ui['project-file'].addEventListener('change',async e=>{
  const f=e.target.files?.[0];e.target.value='';if(f)openFile(f);
});
// The file is read and checked first, so a wrong pick never costs the open bench.
async function openFile(f){
  try{
    if(f.size>1_000_000)throw Error('Choose a bench file no larger than 1 MB.');
    const file=await f.text();if(troubleshooting?.openExercise(file))return;
    const s=parseFile(file);if(!await confirmReplace())return;
    reset(s,'Opened '+s.name+'. Power off.',true);
  }catch(error){announce(error.message);render()}
}
const carriesFile=e=>[...e.dataTransfer?.types??[]].includes('Files');
document.addEventListener('dragover',e=>{if(!carriesFile(e))return;e.preventDefault();document.body.classList.toggle('file-over',!document.querySelector('dialog[open]'));});
document.addEventListener('dragleave',e=>{if(!e.relatedTarget)document.body.classList.remove('file-over');});
document.addEventListener('drop',e=>{
  if(!carriesFile(e))return;
  e.preventDefault();document.body.classList.remove('file-over');
  if(e.dataTransfer.files[0]&&!document.querySelector('dialog[open]'))openFile(e.dataTransfer.files[0]);
});
function save(){
  const file=benchFile(),uri=URL.createObjectURL(new Blob([file],{type:'application/json'}));
  const a=document.createElement('a');a.href=uri;a.download=(state().name.replace(/[^\p{L}\p{N} -]+/gu,'').trim()||'Galvani bench')+'.galvani.json';
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(uri),2000);
  baseline=file;recovery.resetNotice();announce('Download requested. The bench opens with power off.');render();
}
ui['save-project'].addEventListener('click',save);
const historyAction=action=>{
  if(!(action==='undo'?history.canUndo:history.canRedo))return;
  const prev=state(),active=document.activeElement;
  const boardFocus=ui.board.contains(active)&&active.matches('.gb-scroll,.g24-bay,.gb-handle,.gb-wire-hit,.gb-jack');
  perform(()=>{history[action]();view.pendingPin=null;announce(action==='undo'?'Change undone.':'Change redone.');});
  if(!boardFocus)return;
  const now=state();
  const module=now.components.find(x=>!prev.components.some(y=>y.id===x.id));
  if(module&&board.focusEquipment(module.id))return;
  const wire=now.wires.find(x=>!prev.wires.some(y=>y.id===x.id));
  if(wire&&board.focusLead(wire.id))return;
  if(!active.isConnected){
    const removedModule=prev.components.find(x=>!now.components.some(y=>y.id===x.id));
    const removedLead=prev.wires.find(x=>!now.wires.some(y=>y.id===x.id));
    focusAfterRemoval(removedModule,removedLead);
  }
};
ui.undo.addEventListener('click',()=>historyAction('undo'));
ui.redo.addEventListener('click',()=>historyAction('redo'));
const togglePower=()=>perform(()=>{history.transient({...state(),power:!state().power});announce('')});
ui['power-toggle'].addEventListener('click',togglePower);
ui['mode-select'].addEventListener('change',e=>perform(()=>{set({...state(),mode:e.target.value==='ac'?'ac':'dc'});announce('')}));
ui['frequency-input'].addEventListener('change',e=>perform(()=>{
  const frequency=checkFrequency(e.target.valueAsNumber);
  set({...state(),frequency});announce('');
}));
ui['project-name']?.addEventListener('change',e=>perform(()=>{
  let name=e.target.value.trim().slice(0,80)||'Untitled bench';
  e.target.value=name;set({...state(),name});announce('');
}));
document.addEventListener('keydown',e=>{
  if(e.defaultPrevented||e.isComposing||document.querySelector('dialog[open]'))return;
  if(e.key==='Escape'&&(view.pendingPin||view.placeType)){e.preventDefault();cancel();return}
  if(activeType(e.target))return;
  const control=e.ctrlKey||e.metaKey,key=e.key.toLowerCase();
  if(control&&key==='z'){e.preventDefault();historyAction(e.shiftKey?'redo':'undo');return}
  if(control&&key==='y'){e.preventDefault();historyAction('redo');return}
  if(control&&key==='s'){e.preventDefault();save();return}
  if(control&&key==='d'){e.preventDefault();duplicate();return}
  // Single keys work only while focus is on the board, never while typing or browsing.
  if(control||e.altKey||!ui.board.contains(document.activeElement)||view.pendingPin||view.placeType)return;
  const act={'+':()=>board.zoomBy(1.25),'=':()=>board.zoomBy(1.25),'-':()=>board.zoomBy(.8),'0':()=>board.fit(true),
    r:rotate,
    escape:()=>{if(view.selectedId)perform(()=>choose(null));}}[key];
  if(act){e.preventDefault();act();}
});
// Captured first: sockets, leads and module handles have their own use for Enter.
document.addEventListener('keydown',e=>{
  if(!(e.ctrlKey||e.metaKey)||e.key!=='Enter'||e.repeat||e.isComposing||activeType(e.target)||document.querySelector('dialog[open]'))return;
  e.preventDefault();e.stopPropagation();togglePower();
},true);
const selectedPart=()=>state().components.find(c=>c.id===view.selectedId);
function duplicate(){
  if(!selectedPart())return;
  let added=null;
  perform(()=>{
    const create=isRack(state())?(s,type)=>addRackPart(s,type,undefined,addPart):addPart;
    const next=duplicatePart(state(),view.selectedId,create);
    set(next.state);added=next.id;
    view={selectedId:next.id,pendingPin:null,placeType:null};
    announce(next.id+' added with the same settings.');
  });
  if(added){board.reveal?.(added);board.focusEquipment(added);}
}
function rotate(){
  const part=selectedPart();
  if(part&&!isRack(state()))perform(()=>{set(rotatePart(state(),part.id));announce(part.id+' rotated.')});
}
ui.board.addEventListener('keydown',e=>{
  if(e.key!=='ContextMenu'&&!(e.key==='F10'&&e.shiftKey))return;
  e.preventDefault();e.stopPropagation();
  document.activeElement.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}));
});
ui.board.addEventListener('contextmenu',e=>{
  if(view.pendingPin||view.placeType){e.preventDefault();cancel();return;}
  const module=e.target.closest('.gb-module'),lead=e.target.closest('.gb-wire-hit'),bay=e.target.closest('.g24-bay');
  if(e.target.closest('.gb-tools'))return;
  if(module){
    const id=module.dataset.componentId;perform(()=>choose(id));
    const wired=state().wires.some(w=>w.from.id===id||w.to.id===id);
    openContextMenu(e,[
      {id:'duplicate',label:'Duplicate',shortcut:'Ctrl + D',act:duplicate},
      ...(isRack(state())?[]:[{id:'rotate',label:'Rotate',shortcut:'R',act:rotate}]),
      {id:'disconnect',label:'Disconnect leads',enabled:wired,act:()=>perform(()=>{set(disconnectPart(state(),id));announce('Leads disconnected from '+id+'.')})},
      null,{id:'remove',label:'Remove',shortcut:'Del',act:()=>remove(id,{focusBoard:true})},
    ],id+' commands');
  }else if(lead){
    lead.dispatchEvent(new MouseEvent('click',{bubbles:true}));const id=view.selectedId;
    openContextMenu(e,[{id:'remove-lead',label:'Remove lead',shortcut:'Del',act:()=>remove(id,{focusBoard:true})}],'Lead commands');
  }else openContextMenu(e,[
    ...(bay?[{id:'install',label:'Install module…',act:()=>bay.click()},null]:[]),
    {id:'fit',label:'Fit bench',shortcut:'0',act:()=>board.fit(true)},
    isRack(state())?{id:'free',label:'Switch to free bench',act:()=>setLayout('free')}:{id:'rack',label:'Switch to 3 × 3 rack',act:()=>setLayout('rack')},
  ],'Board commands');
});
// Every tool window closes when its backdrop is pressed, not only through Close.
let pressedBackdrop=null;
const onBackdrop=e=>{
  if(!(e.target instanceof HTMLDialogElement))return null;
  const r=e.target.getBoundingClientRect();
  return e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom?e.target:null;
};
document.addEventListener('pointerdown',e=>{pressedBackdrop=onBackdrop(e);});
document.addEventListener('click',e=>{if(pressedBackdrop&&onBackdrop(e)===pressedBackdrop&&pressedBackdrop.open)pressedBackdrop.close();pressedBackdrop=null;});
$('g24-layout').addEventListener('change',e=>setLayout(e.target.value));
attachSynchroscope24();
const drawing25=mountDrawing25(state);
const sweep29=mountSweep29({
  getState:state,
  getSnapshot:()=>{
    if(troubleshooting?.hasActiveExercise())throw Error('Finish or leave the troubleshooting exercise before running a sweep.');
    return state();
  },
  download:(name,type,text)=>{
    const url=URL.createObjectURL(new Blob([text],{type})),link=document.createElement('a');
    link.href=url;link.download=name;document.body.append(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),5000);
  },
});
mountMenus24({notebook:log,duplicate,rotate,isModule:id=>state().components.some(c=>c.id===id),openSweep:anchor=>sweep29.open(anchor),openDrawing:anchor=>drawing25.open(anchor),getState:state,getSelected:()=>view.selectedId,getLayout:()=>isRack(state())?'rack':'free',getCaptures:()=>log?.getCaptures?.()??[],
 removeSelected:()=>{if(view.selectedId)remove(view.selectedId);},clearLeads:()=>perform(()=>{if(!state().wires.length)return;set({...state(),wires:[]});view.pendingPin=null;announce('Leads removed. Undo to restore them.');}),
 openScope:anchor=>openVector24('scope',{getState:state,getResult:updateResult,anchor}),openPhasor:anchor=>openVector24('phasor',{getState:state,getResult:updateResult,anchor}),
 setLayout,fit:()=>board.fit(true),zoomBy:factor=>board.zoomBy(factor),openLab,openAnalyzer:anchor=>openSpectrum24({getState:state,anchor}),
 announce:text=>perform(()=>announce(text)),selectEquipment:()=>{const el=document.querySelector('.gs-library');el.open=true;el.querySelector('input[type=search]')?.focus();}});
render();
