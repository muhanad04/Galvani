import { restoreRack } from './rack24.mjs';
import { CATALOG } from './catalog.mjs';
import { parseMotorRun } from './motor22-settings.mjs';

export const BOARD={width:1400,height:900,grid:20};
export const FILE_FORMAT='project-galvani-board';
const LIMITS={components:64,wires:160,name:80,frequencyMin:.01,frequencyMax:10_000_000};
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const clamp=(x,lo,hi)=>Math.min(Math.max(x,lo),hi);
const spec=type=>own(CATALOG,type)?CATALOG[type]:null;
const validID=id=>typeof id==='string'&&/^[A-Za-z][A-Za-z0-9_-]{0,23}$/.test(id);
const fail=msg=>{throw new Error(msg)};
const numeric=(x,msg)=>Number.isFinite(x)?x:fail(msg);
const label=x=>typeof x==='string'?x.trim().slice(0,LIMITS.name):'';
const clone=x=>structuredClone(x);
const same=(a,b)=>a.id===b.id&&a.pin===b.pin;
const readUnit=(f,key,val)=>{
  if(f.type==='boolean')return typeof val==='boolean'?val:fail(key+' must be on or off.');
  if(!Number.isFinite(val))fail('Enter a valid number for '+(f.label||key)+'.');
  const rawScale=f.scale??1;
  // Bounds describe the number shown in the inspector; equipment stores SI.
  if(f.min!=null&&val<f.min*rawScale-1e-12*Math.abs(f.min*rawScale))fail((f.label||key)+' is below its range.');
  if(f.max!=null&&val>f.max*rawScale+1e-12*Math.abs(f.max*rawScale))fail((f.label||key)+' is above its range.');
  return val;
};
function paramsFor(type,values){
  const item=spec(type);
  if(!item)fail('Unknown equipment.');
  const defaults=item.defaults??{};
  if(values==null)values={};
  if(typeof values!=='object'||Array.isArray(values))fail('Invalid equipment settings.');
  const fields=new Map((item.fields??[]).map(f=>[f.key,f]));
  return Object.fromEntries(Object.entries(defaults).map(([k,d])=>{
    const v=own(values,k)?values[k]:d,f=fields.get(k);
    return [k,f?readUnit(f,k,v):typeof d==='boolean'?(typeof v==='boolean'?v:fail('Invalid switch state.')):numeric(v,'Invalid equipment value.')];
  }));
}
function body(type,x,y,rotation=0){
  const item=spec(type), flipped=rotation%180!==0;
  const w=(flipped?item.height:item.width)??160, h=(flipped?item.width:item.height)??120;
  return {x:clamp(x,0,BOARD.width-w),y:clamp(y,0,BOARD.height-h),w,h};
}
function angle(x=0){
  if(![0,90,180,270].includes(x))fail('Invalid equipment rotation.');
  return x;
}
function checkTerminal(state,p){
  if(!p||typeof p!=='object')fail('A wire is missing its terminal.');
  const part=state.components.find(c=>c.id===p.id);
  if(!part||!spec(part.type).pins.some(pin=>pin.id===p.pin))fail('The terminal is no longer on this board.');
  return {id:part.id,pin:p.pin};
}
export function makeEmpty(){return {name:'Untitled bench',mode:'dc',frequency:60,power:false,components:[],wires:[]}}
export function parseState(item){
  if(!item||typeof item!=='object'||Array.isArray(item))fail('The bench file does not contain a board.');
  const {components,wires}=item;
  if(!Array.isArray(components)||components.length>LIMITS.components||!Array.isArray(wires)||wires.length>LIMITS.wires)fail('The bench contains too many or invalid components or leads.');
  if(item.mode!=='dc'&&item.mode!=='ac')fail('Choose DC or AC analysis.');
  const state={...makeEmpty(),name:label(item.name)||'Untitled bench',mode:item.mode,frequency:checkFrequency(item.frequency),power:false};
  if(Object.hasOwn(item,'motorRun'))state.motorRun=parseMotorRun(item.motorRun);
  const used=new Set();
  for(const c of components){
    if(!c||!validID(c.id)||used.has(c.id)||!spec(c.type))fail('Invalid or duplicate equipment ID.');
    const rotation=angle(c.rotation), x=numeric(c.x,'Invalid board coordinate.'), y=numeric(c.y,'Invalid board coordinate.');
    const b=body(c.type,x,y,rotation);
    if(x<0||y<0||x>BOARD.width||y>BOARD.height)fail('Equipment is outside the board.');
    used.add(c.id);state.components.push({id:c.id,type:c.type,x:b.x,y:b.y,rotation,params:paramsFor(c.type,c.params)});
  }
  const wireIDs=new Set();
  for(const w of wires){
    if(!w||!validID(w.id)||wireIDs.has(w.id))fail('Invalid or duplicate lead ID.');
    const from=checkTerminal(state,w.from),to=checkTerminal(state,w.to);
    if(same(from,to))fail('A lead cannot plug into the same terminal at both ends.');
    if(state.wires.some(v=>(same(v.from,from)&&same(v.to,to))||(same(v.from,to)&&same(v.to,from))))fail('Duplicate lead.');
    wireIDs.add(w.id);state.wires.push({id:w.id,from,to});
  }
  if(item.layout==='rack')return restoreRack(item,state);
  if(item.layout==='free')return {...state,layout:'free'};
  if(item.layout!=null)fail('Unknown board layout.');
  return state;
}
export function parseFile(text){
  if(typeof text!=='string'||text.length>1_000_000)fail('This bench file is too large.');
  let data;try{data=JSON.parse(text)}catch{fail('This is not a valid Galvani bench file.')}
  if(data?.format!==FILE_FORMAT||data.version!==2)fail('Choose a Galvani bench file (.galvani.json).');
  return parseState(data.board);
}
export function renderFile(state){
  return JSON.stringify({format:FILE_FORMAT,version:2,board:{...state,power:false}},null,2)+'\n';
}
export function checkFrequency(x){
  if(!Number.isFinite(x)||x<LIMITS.frequencyMin||x>LIMITS.frequencyMax)fail('Enter a frequency from 0.01 Hz to 10 MHz.');
  return x;
}
function equipID(c,type){
  let prefix=(spec(type)?.prefix??'X').replace(/[^a-z0-9_-]/gi,'').slice(0,8);
  if(!/^[a-z]/i.test(prefix))prefix='X';
  const used=new Set(c.map(x=>x.id));let n=1;
  while(used.has(prefix+n))n++;
  return prefix+n;
}
function findPosition(state,type){
  for(let y=80;y<BOARD.height-80;y+=BOARD.grid*2)for(let x=80;x<BOARD.width-100;x+=BOARD.grid*2){
    const a=body(type,x,y);
    if(a.x!==x||a.y!==y)continue;
    if(!state.components.some(c=>{const b=body(c.type,c.x,c.y,c.rotation);return a.x<b.x+b.w+16&&a.x+a.w+16>b.x&&a.y<b.y+b.h+16&&a.y+a.h+16>b.y;}))return a;
  }
  return body(type,80,80);
}
export function addPart(state,type,x,y){
  if(!spec(type))fail('Choose equipment from the library.');
  if(state.components.length>=LIMITS.components)fail('The board already has 64 pieces of equipment.');
  const point=Number.isFinite(x)&&Number.isFinite(y)?body(type,Math.round(x/BOARD.grid)*BOARD.grid,Math.round(y/BOARD.grid)*BOARD.grid):findPosition(state,type);
  const id=equipID(state.components,type), p={id,type,x:point.x,y:point.y,rotation:0,params:paramsFor(type)};
  return {state:{...state,components:[...state.components,p]},id};
}
function edit(state,id,fn){
  if(!state.components.some(p=>p.id===id))fail('Select equipment on the board first.');
  return {...state,components:state.components.map(p=>p.id===id?fn(p):p)};
}
export function movePart(state,id,x,y){return edit(state,id,p=>{
  const b=body(p.type,Math.round(numeric(x,'Invalid board position.')/BOARD.grid)*BOARD.grid,Math.round(numeric(y,'Invalid board position.')/BOARD.grid)*BOARD.grid,p.rotation);
  return {...p,x:b.x,y:b.y};
})}
export function rotatePart(state,id){return edit(state,id,p=>{
  const rotation=(p.rotation+90)%360,b=body(p.type,p.x,p.y,rotation);
  return {...p,rotation,x:b.x,y:b.y};
})}
export function updatePart(state,id,patch){return edit(state,id,p=>({...p,params:paramsFor(p.type,{...p.params,...patch})}))}
export function duplicatePart(state,id,create=addPart){
  const source=state.components.find(p=>p.id===id);
  if(!source)fail('Select equipment on the board first.');
  const copy=create(state,source.type,source.x+2*BOARD.grid,source.y+2*BOARD.grid);
  return {id:copy.id,state:edit(copy.state,copy.id,p=>({...p,params:{...source.params},rotation:p.slot==null?source.rotation:0}))};
}
export function removePart(state,id){
  if(!state.components.some(p=>p.id===id))return state;
  return {...state,components:state.components.filter(p=>p.id!==id),wires:state.wires.filter(w=>w.from.id!==id&&w.to.id!==id)};
}
export function connectLead(state,left,right){
  const from=checkTerminal(state,left),to=checkTerminal(state,right);
  if(same(from,to))fail('Choose a different terminal.');
  if(state.wires.length>=LIMITS.wires)fail('The board already has 160 leads.');
  if(state.wires.some(w=>(same(w.from,from)&&same(w.to,to))||(same(w.from,to)&&same(w.to,from))))fail('Those terminals are already connected.');
  const used=new Set(state.wires.map(w=>w.id));let n=1;while(used.has('W'+n))n++;
  return {...state,wires:[...state.wires,{id:'W'+n,from,to}]};
}
export function disconnectTerminal(state,id,pin){
  const end={id,pin};
  return {...state,wires:state.wires.filter(w=>!same(w.from,end)&&!same(w.to,end))};
}
export function disconnectPart(state,id){
  return {...state,wires:state.wires.filter(w=>w.from.id!==id&&w.to.id!==id)};
}
export function removeLead(state,id){
  if(!state.wires.some(w=>w.id===id))return state;
  return {...state,wires:state.wires.filter(w=>w.id!==id)};
}
export function makeHistory(initial){
  let current=initial, undo=[],redo=[];
  return {get current(){return current},get canUndo(){return undo.length>0},get canRedo(){return redo.length>0},
    set(next){
      if(next===current||JSON.stringify(next)===JSON.stringify(current))return false;
      undo=[...undo.slice(-59),current]; current=next; redo=[];return true;
    },
    transient(next){current=next;return current},
    undo(){if(undo.length){const power=current.power;redo.push(current);current={...undo.pop(),power}}return current},
    redo(){if(redo.length){const power=current.power;undo.push(current);current={...redo.pop(),power}}return current},
    reset(next){current=clone(next);undo=[];redo=[];return current}
  };
}
