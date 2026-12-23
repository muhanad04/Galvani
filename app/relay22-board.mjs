const part = (id,type,x,y,params={}) => ({id,type,x,y,params,rotation:0});
const lead = (n,x,a,y,b) => ({id:'W'+n,from:{id:x,pin:a},to:{id:y,pin:b}});
export function makeRelayBoard(wired=true){
  const components=[
    part('V1','dc-source',240,225,{voltage:24}),
    part('K1','relay-coil',530,225,{resistance:240,inductance:.24}),
    part('S1','switch',810,225,{closed:true}),
    part('OSC1','scope',565,480),
    part('GND1','ground',830,487),
  ];
  const wires=wired?[
    lead(1,'V1','p','K1','a'),lead(2,'K1','b','S1','a'),
    lead(3,'S1','b','V1','n'),lead(4,'OSC1','a+','S1','a'),
    lead(5,'OSC1','a-','V1','n'),lead(6,'GND1','g','V1','n'),
  ]:[];
  return {name:wired?'Relay clamp comparison':'Wire a relay bench',mode:'dc',frequency:50,power:false,components,wires};
}
export function readRelayBoard(s,{allowOpen=false,allowOff=false}={}){
  const no=reason=>({ready:false,reason});
  if(s.mode!=='dc')return no('Set the board to DC.');
  const one=type=>s.components.filter(c=>c.type===type);
  const sets=['dc-source','relay-coil','switch','scope'].map(one);
  if(sets.some(x=>x.length!==1))return no('Place one DC supply, relay coil, switch and oscilloscope, or load the relay bench.');
  const [supply,coil,contact,scope]=sets.map(x=>x[0]);
  const grounds=one('ground');
  if(s.components.length!==4+grounds.length)return no('Remove extra equipment. Use only the supply, coil, switch, scope and optional ground jacks.');
  const addr=(id,pin)=>id+'.'+pin;
  const parent=new Map();
  function root(k){
    if(!parent.has(k))parent.set(k,k);
    if(parent.get(k)!==k)parent.set(k,root(parent.get(k)));
    return parent.get(k);
  }
  const join=(a,b)=>parent.set(root(a),root(b));
  for(const w of s.wires)join(addr(w.from.id,w.from.pin),addr(w.to.id,w.to.pin));
  for(const g of grounds.slice(1))join(addr(grounds[0].id,'g'),addr(g.id,'g'));
  const vp=root(addr(supply.id,'p')),vn=root(addr(supply.id,'n')),q=root(addr(contact.id,'a'));
  const at=(p,k,n)=>root(addr(p.id,k))===n;
  if(new Set([vp,vn,q]).size!==3)return no('Short circuit: supply +, supply − and Switch A must be on separate nodes.');
  if(!at(coil,'a',vp))return no('Connect DC supply + to relay coil +.');
  if(!at(coil,'b',q))return no('Connect relay coil − to Switch A.');
  if(!at(contact,'b',vn))return no('Connect Switch B to DC supply −.');
  if(!at(scope,'a+',q)||!at(scope,'a-',vn))return no('Connect scope A+ to Switch A and A− to DC supply −.');
  if(s.wires.some(w=>[w.from,w.to].some(x=>x.id===scope.id&&x.pin.startsWith('b'))))return no('Disconnect scope channel B. Coil current is taken from the simulation.');
  if(grounds.some(g=>!at(g,'g',vn)))return no('Connect each ground jack to DC supply −, or remove it.');
  const {voltage:supplyV}=supply.params,{resistance:resistanceOhm,inductance:inductanceH}=coil.params;
  if(!Number.isFinite(supplyV)||supplyV<=0||supplyV>120)return no('Set the supply above 0 V and no higher than 120 V.');
  const tau=inductanceH/resistanceOhm;
  if(!Number.isFinite(tau)||tau<1e-6||tau>2||supplyV/resistanceOhm>5)return no('Use a coil time constant (L/R) of 1 µs to 2 s and an initial current of at most 5 A.');
  if(!s.power&&!allowOff)return no('Turn on Bench power to capture.');
  if(!contact.params.closed&&!allowOpen)return no('Close the switch to energize the coil.');
  return {ready:true,supplyV,resistanceOhm,inductanceH,switchId:contact.id};
}
