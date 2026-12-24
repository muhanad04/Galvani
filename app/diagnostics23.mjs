import {CATALOG} from './catalog.mjs';

// Topological view of the actual patchboard, never meter or planted fault state.
// A patch net includes only ideal wire, a closed contact, and the common reference.
export function analyzeConnections(board){
  const terminals=new Map(), links=[], warnings=[];
  const components=board?.components??[], wires=board?.wires??[];
  const addr=(id,pin)=>JSON.stringify([id,pin]);
  const sort=new Intl.Collator('en',{numeric:true}).compare;
  for(const {id,type,params} of components){
    for(const p of CATALOG[type]?.pins??[]){
      const key=addr(id,p.id);
      terminals.set(key,{key,id,pin:p.id,label:p.label,module:CATALOG[type].label,type,leads:0,parent:key,params});
    }
  }
  function root(k){const t=terminals.get(k);if(t.parent!==k)t.parent=root(t.parent);return t.parent}
  function connect(a,b,kind,id=null){
    const a0=root(a),b0=root(b);
    if(a0!==b0)terminals.get(b0).parent=a0;
    links.push({a,b,kind,id});
  }
  for(const w of wires){
    const a=addr(w.from.id,w.from.pin),b=addr(w.to.id,w.to.pin);
    if(!terminals.has(a)||!terminals.has(b)||a===b)continue;
    terminals.get(a).leads++;terminals.get(b).leads++;
    connect(a,b,'lead',w.id);
  }
  for(const c of components)if(c.type==='switch'&&c.params?.closed===true)connect(addr(c.id,'a'),addr(c.id,'b'),'contact',c.id);
  const grounds=[...terminals.values()].filter(t=>t.type==='ground').sort((a,b)=>sort(a.id,b.id));
  for(const g of grounds.slice(1))connect(grounds[0].key,g.key,'reference');
  const groups=new Map();
  const first=[...terminals.values()].sort((a,b)=>sort(a.id,b.id)||sort(a.pin,b.pin));
  for(const t of first){
    const key=root(t.key);
    if(!groups.has(key))groups.set(key,{reference:false,members:[],links:[]});
    const net=groups.get(key);
    net.reference ||= t.type==='ground';
    net.members.push({id:t.id,pin:t.pin,label:t.label,module:t.module,leads:t.leads});
  }
  for(const l of links)groups.get(root(l.a)).links.push({kind:l.kind,id:l.id});
  const nets=[...groups.values()].sort((a,b)=>Number(b.reference)-Number(a.reference));
  let n=0;
  for(const net of nets)net.label=net.reference?'Reference':net.members.length>1?'Net '+(++n):'Unjoined jack';
  for(const c of components){
    function pair(a,b,{optional=false,source=false,label=''}={}){
      const x=terminals.get(addr(c.id,a)),y=terminals.get(addr(c.id,b));
      if(!x||!y)return;
      const heading=c.id+(label?' '+label:'');
      if(root(x.key)===root(y.key)){
        if(source)warnings.push({severity:'check',id:c.id,text:heading+': Supply short: + and − share one net. Remove the joining lead or open the switch.'});
        else if(x.leads&&y.leads)warnings.push({severity:'notice',id:c.id,text:heading+(c.type==='transformer'?': winding is shorted by a lead.':': both inputs are on one net (0 V difference).')});
      }else if(!x.leads||!y.leads){
        if(optional&&!x.leads&&!y.leads)return;
        const missing=[x,y].filter(t=>!t.leads).map(t=>t.label).join(' and ');
        warnings.push({severity:'notice',id:c.id,text:heading+': connect a lead to '+missing+'.'});
      }
    }
    if(c.type==='dc-source'||c.type==='ac-source')pair('p','n',{source:true,optional:true});
    if(c.type==='voltmeter')pair('p','n',{optional:true});
    if(c.type==='scope'){pair('a+','a-',{optional:true,label:'channel A'});pair('b+','b-',{optional:true,label:'channel B'});}
    if(c.type==='wattmeter')pair('v+','v-',{optional:true,label:'voltage inputs'});
    if(c.type==='transformer'){
      pair('h1','h2',{optional:true,label:'primary'});
      pair('x1','x2',{optional:true,label:'secondary'});
      if(board?.mode==='dc'&&['h1','h2','x1','x2'].some(p=>terminals.get(addr(c.id,p))?.leads))
        warnings.push({severity:'notice',id:c.id,text:c.id+': a transformer passes no DC between windings. Select AC.'});
    }
    if(c.type==='three-phase-source'){
      const phaseNets=new Map();
      let patched=false;
      for(const p of ['a','b','c']){
        const terminal=terminals.get(addr(c.id,p));
        if(!terminal)continue;
        const net=root(terminal.key);
        if(!phaseNets.has(net))phaseNets.set(net,[]);
        phaseNets.get(net).push(terminal.label);
        patched ||= terminal.leads>0;
      }
      for(const joined of phaseNets.values())if(joined.length>1)
        warnings.push({severity:'check',id:c.id,text:c.id+': phases '+joined.join(' / ')+' share one net. Remove the joining lead or open the switch.'});
      if(patched&&board?.mode==='dc')
        warnings.push({severity:'notice',id:c.id,text:c.id+': three-phase supply is inactive in DC. Select AC to energize it.'});
      // Two-phase-terminal lab circuits are valid: the unpatched phase does
      // not make a generic line-to-line measurement incomplete.
    }
  }
  warnings.sort((a,b)=>Number(b.severity==='check')-Number(a.severity==='check')||sort(a.id,b.id));
  return {nets,warnings,terminalCount:terminals.size,leadCount:links.filter(l=>l.kind==='lead').length};
}

export function mountDiagnostics(host,{getState,onSelect}={}){
 const doc=host.ownerDocument;
 function node(tag,parent,text,cls){
   const e=doc.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;parent?.append(e);return e;
 }
 const root=node('section',null,null,'diag23');
 const head=node('div',root,null,'diag23-head');
 const stats=node('p',head,'','diag23-stats');stats.setAttribute('aria-live','polite');
 const filter=node('label',head,null,'diag23-search');node('span',filter,'Find a jack or net');
 const input=node('input',filter);input.type='search';input.placeholder='R1 or OSC1';input.autocomplete='off';
 const allLabel=node('label',head,null,'diag23-toggle');
 const all=node('input',allLabel);all.type='checkbox';node('span',allLabel,'Show unjoined jacks');
 const warnings=node('div',root,null,'diag23-notices');warnings.setAttribute('aria-label','Connections to check');
 const list=node('div',root,null,'diag23-list');
 host.replaceChildren(root);
 let previous='';
 function render(){
   const board=getState?.(), key=JSON.stringify([board?.components?.map(p=>[p.id,p.type,p.type==='switch'?!!p.params?.closed:null]),board?.wires,board?.mode,input.value,all.checked]);
   if(key===previous)return;
   previous=key;
   const {nets,warnings:issues,terminalCount,leadCount}=analyzeConnections(board);
   stats.textContent=terminalCount+' '+(terminalCount===1?'jack':'jacks')+' · '+leadCount+' '+(leadCount===1?'lead':'leads');
   warnings.replaceChildren();
   if(issues.length){
      node('h3',warnings,'Connection checks');
      const rows=node('ul',warnings);
      for(const w of issues){const el=node('li',rows,w.text);el.dataset.severity=w.severity;}
   }
   const query=input.value.trim().toLowerCase();
   const found=nets.filter(n=>(all.checked||query||n.reference||n.members.length>1)&&(!query||
      [n.label,...n.members.flatMap(m=>[m.id,m.label,m.module,m.id+' '+m.label]),...n.links.map(l=>l.id??'')].some(v=>v.toLowerCase().includes(query))));
   list.replaceChildren();
   if(!found.length){
      node('p',list,!terminalCount?'Add a module to see its jacks.':query?'No matching jacks or nets.':'Connect a lead or select Show unjoined jacks.','diag23-empty');return;
   }
   for(const n of found){
     const card=node('article',list,null,'diag23-card');
     const title=node('div',card,null,'diag23-card-head');
     node('h3',title,n.label);
     const counts=['lead','contact','reference'].map(kind=>[kind,n.links.filter(l=>l.kind===kind).length]).filter(([,v])=>v);
     node('p',title,counts.length?counts.map(([kind,v])=>kind==='reference'?'common reference':v+' '+kind+(v===1?'':'s')).join(' · '):'No direct link');
     const jacks=node('ul',card,null,'diag23-jacks');
     for(const m of n.members){
       const item=node('li',jacks);
       const b=node('button',item,m.id+' · '+m.label,'diag23-terminal');b.type='button';b.dataset.id=m.id;b.dataset.pin=m.pin;
       b.setAttribute('aria-label','Locate '+m.id+' '+m.module+' jack '+m.label);
       if(!onSelect)b.disabled=true;
       node('span',item,m.module+(m.leads?' · '+m.leads+' '+(m.leads===1?'lead':'leads'):' · no lead'),'diag23-jack-info');
       b.addEventListener('click',()=>onSelect?.({id:m.id,pin:m.pin}));
     }
   }
 }
 input.addEventListener('input',render);all.addEventListener('change',render);
 render();
 return {render,refresh:render};
}
