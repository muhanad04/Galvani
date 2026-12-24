// Fixed rails, original faceplates. Electrical net endpoints are always IDs/pins, never rack addresses.
export const ROWS=[{y:20,h:166},{y:198,h:106},{y:316,h:166}];
export const FRAME={x:26,y:26,w:832,h:500};
export const BAYS=Array.from({length:9},(_,i)=>{
 const row=Math.floor(i/3),col=i%3,{y,h}=ROWS[row],x=20+264*col;
 return Object.freeze({i,row,col,code:'ABC'[row]+(col+1),left:x,top:y,x:x+FRAME.x+4,y:y+FRAME.y+4,w:248,h:h-8,bw:256,bh:h});
});
const HALF=new Set(['resistor','capacitor','inductor','ground','switch','voltmeter','ammeter']);
export const fitsBay=(type,slot)=>!!BAYS[slot]&&(BAYS[slot].row!==1||HALF.has(type));
export const isRack=s=>s.layout==='rack';
export const bayOf=(state,i)=>state.components.find(c=>c.slot===i);
export function nearestBay(x,y){let best=null,dist=Infinity;for(const b of BAYS){const dx=Math.max(b.x-4-x,0,x-b.x-b.w-4),dy=Math.max(b.y-4-y,0,y-b.y-b.h-4);let d=dx*dx+dy*dy;if(d<dist){dist=d;best=b;}}return best;}
export function bayAt(x,y){return BAYS.find(b=>x>=b.x-4&&x<=b.x+b.w+4&&y>=b.y-4&&y<=b.y+b.h+4);}
export const canFitRack=state=>state.components.length<=9&&state.components.filter(c=>!HALF.has(c.type)).length<=6;
const desired={'dc-source':[0], 'ac-source':[0], 'three-phase-source':[0], 'induction-motor':[1], transformer:[1,2,7], 'load-bank':[1,7], 'relay-coil':[1], scope:[2,8],wattmeter:[2,8],voltmeter:[2,4],ammeter:[4,5],ground:[6,8,5],switch:[3,4],resistor:[3,4,5],capacitor:[4,5,3],inductor:[5,3,4]};
export function nextBay(state,type){
 const order=[...new Set([...(desired[type]||[]),...(HALF.has(type)?[3,4,5]:[]),0,1,2,6,7,8])];
 return order.find(i=>fitsBay(type,i)&&!bayOf(state,i));
}
const mounted=(c,slot)=>({...c,slot,rotation:0,x:BAYS[slot].x,y:BAYS[slot].y});
export function requireBay(state,type,i){
 if(!Number.isInteger(i)||i<0||i>8)throw Error('Choose one of the nine rack bays.');
 if(!fitsBay(type,i))throw Error(BAYS[i].code+' is a half-height bay. Choose row A or C for this module.');
 if(bayOf(state,i))throw Error('Bay '+BAYS[i].code+' is occupied. Choose an empty bay.');
}
export function addRackPart(state,type,slot,create){
 if(state.components.length>=9)throw Error('All nine bays are occupied. Remove a module or switch to the free bench.');
 const i=slot??nextBay(state,type);
 if(i==null)throw Error('No compatible bay is empty. Use a full-height bay in row A or C, or switch to the free bench.');
 requireBay(state,type,i);const a=create(state,type,BAYS[i].x,BAYS[i].y);
 return {...a,state:{...a.state,components:a.state.components.map(c=>c.id===a.id?mounted(c,i):c)}};
}
export function moveRackPart(state,id,i){
 const c=state.components.find(c=>c.id===id);if(!c)throw Error('Select a mounted module first.');
 if(!Number.isInteger(i)||!BAYS[i])throw Error('Release the module over a rack bay.');
 if(c.slot===i)return state;
 const other=bayOf(state,i);
 if(!fitsBay(c.type,i)||(other&&!fitsBay(other.type,c.slot)))throw Error('The move would place a full-height module in a half-height bay. Nothing moved.');
 return {...state,components:state.components.map(p=>p.id===id?mounted(p,i):other&&p.id===other.id?mounted(p,c.slot):p)};
}
export function toRack(s){
 if(isRack(s))return s;
 if(!canFitRack(s))throw Error('This setup needs the free bench. The rack holds nine modules, up to six full-height.');
 // Reserve full-height bays first so a compatible packing is always found.
 const plan={components:[]},slots=new Map();
 for(const c of [...s.components].sort((a,b)=>Number(HALF.has(a.type))-Number(HALF.has(b.type)))){
  const slot=nextBay(plan,c.type);plan.components.push({slot});slots.set(c.id,slot);
 }
 return {...s,layout:'rack',components:s.components.map(c=>mounted({...c,freePose:{x:c.x,y:c.y,rotation:c.rotation||0}},slots.get(c.id)))};
}
export function toFree(s){
 if(!isRack(s))return s;
 return {...s,layout:'free',components:s.components.map(({slot,freePose,...c})=>({...c,...(freePose||{})}))};
}
export function restoreRack(original,parsed){
 const rack={...parsed,layout:'rack',components:[]};
 for(const c of parsed.components){
  const data=original.components.find(q=>q.id===c.id),slot=data.slot;
  requireBay(rack,c.type,slot);
  const p=data.freePose,freePose= p&&Number.isFinite(p.x)&&p.x>=0&&p.x<=1400&&Number.isFinite(p.y)&&p.y>=0&&p.y<=900&&[0,90,180,270].includes(p.rotation)?{x:p.x,y:p.y,rotation:p.rotation}:undefined;
  rack.components.push(mounted({...c,...(freePose?{freePose}:{})},slot));
 }
 return rack;
}
