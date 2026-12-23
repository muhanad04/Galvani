/* An original desktop menu, shared measurement notebook and print sheet.
 * All commands operate on the same mounted board; no separate instrument store. */
import {BAYS, bayOf, isRack} from './rack24.mjs';
import {CATALOG} from './catalog.mjs';
import {compareReadings} from './evidence.mjs';
import {NOTEBOOK_LIMIT,readingKey,sameRun,notebookJSON,parseNotebook,observationBench} from './notebook26-data.mjs';
import {mountNotebookPlot} from './notebook26-plot.mjs';
import {askTo} from './ask.mjs';
const $=id=>document.getElementById(id);
const make=(tag,parent,text,cls)=>{
  const n=document.createElement(tag);if(text!=null)n.textContent=text;
  if(cls)n.className=cls;if(parent)parent.append(n);return n;
};
const button=(p,label,act,cls)=>{const b=make('button',p,label,cls);b.type='button';b.addEventListener('click',act);return b};
const cell=(row,v)=>make('td',row,v);
const head=(row,v)=>{const t=make('th',row,v);t.scope='col';return t};
const numeric=v=>Number.isFinite(v)?(v===0?'0':String(Number(v.toPrecision(7))).replace(/^-/,'−')):'—';
const key=readingKey;
function note(w,txt){return make('p',w,txt,'m24-note')}
function modal(id,title){
  const d=make('dialog',document.body,null,'m24-dialog');
  d.id='g24-'+id+'-dialog';d.setAttribute('aria-labelledby',d.id+'-heading');
  const h=make('header',d,null,'m24-heading');
  const heading=make('h2',h,title);heading.id=d.id+'-heading';heading.tabIndex=-1;
  button(h,'Close',()=>d.close(),'m24-close').setAttribute('aria-label','Close '+title.toLowerCase());
  const body=make('section',d,null,'m24-body');let restore=null;
  d.addEventListener('close',()=>{if(restore?.isConnected)restore.focus({preventScroll:true})});
  return {d,body,open(anchor){restore=anchor;d.showModal();heading.focus({preventScroll:true})}};
}
function producerText(producer){
  const build=producer?.build?'Galvani '+producer.build:'Producing build unknown';
  const model=producer?.model==='dc-linear-mna'?'DC operating point (linear MNA)':
    producer?.model==='ac-linear-phasor-mna'?'Single-frequency AC phasor (linear MNA)':
    producer?.model||'analysis model unknown';
  return build+' · '+model;
}
function createNotebook(api){
  const {d,body,open}=modal('data','Data table');
  const tool=make('div',body,null,'m24-actions');
  const record=button(tool,'Record readings',()=>{
    notice.hidden=true;document.querySelector('[data-capture-reading]')?.click();refresh(true);
  },'m24-primary');
  record.dataset.recordReadings='';
  const download=button(tool,'Export CSV',()=>document.querySelector('[data-export-evidence]')?.click());
  function saveBlob(text,filename){
    const href=URL.createObjectURL(new Blob([text],{type:'application/json'}));
    const a=make('a',body);a.href=href;a.download=filename;a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(href),2000);
  }
  const save=button(tool,'Save notebook',()=>{
    const view={capture:Number(show.value)||null,...plot.getView()};
    saveBlob(notebookJSON(api.getCaptures(),view),'galvani-measurements.galvani-notebook.json');
  });
  const load=button(tool,'Open notebook…',()=>file.click());
  const counts=make('span',tool,'','m24-counts');counts.setAttribute('role','status');
  const unavailable=note(body,'');unavailable.hidden=true;
  const file=make('input',body);file.type='file';file.accept='.json,application/json';file.hidden=true;
  file.dataset.notebookFile='';
  const notice=make('p',body,'','nb26-file-status');notice.setAttribute('role','status');notice.hidden=true;
  function fileNotice(message,error=false){
    notice.hidden=false;notice.dataset.error=String(error);notice.textContent=message;
  }
  const controls=make('div',body,null,'m24-selects');
  const select=label=>{const l=make('label',controls);make('span',l,label);return make('select',l)};
  const show=select('Capture'),base=select('Compare with');show.dataset.showCapture='';base.dataset.baselineCapture='';
  let latestComparison=true;
  const title=make('h3',body,'Readings','m24-subtitle nb26-name');
  const meta=make('p',body,'','nb26-run');
  const context=note(body,'');context.hidden=true;
  const wrap=make('div',body,null,'m24-tablewrap'),table=make('table',wrap);
  table.setAttribute('aria-label','Selected measurement capture');
  const provenance=make('details',body,null,'nb26-bindings');
  make('summary',provenance,'Probe connections and bench setup');
  const producer=note(provenance,'');producer.dataset.captureProducer='';
  const ports=make('div',provenance,null,'m24-tablewrap'),portTable=make('table',ports);
  const portRows=make('tbody',portTable);
  const snapshot=button(provenance,'Save captured setup',()=>{
    const s=api.getCaptures().find(s=>String(s.n)===show.value);
    if(s)saveBlob(observationBench(s),'galvani-capture-'+s.n+'.galvani.json');
  });
  snapshot.title='Download this capture’s circuit as a bench file';
  const chart=make('details',body,null,'nb26-chart');make('summary',chart,'XY plot');
  const plot=mountNotebookPlot(chart);
  function refresh(newest=false,saved){
    const all=api.getCaptures?.()??[];
    const runs=new Map();
    for(const s of all)if(!runs.has(s.run))runs.set(s.run,runs.size+1);
    const source=document.querySelector('[data-capture-reading]');
    record.disabled=!source||source.disabled;
    const blocked=record.disabled?(source?.title||'No instrument readings available.') : '';
    unavailable.textContent=blocked;unavailable.hidden=!blocked;
    download.disabled=save.disabled=!all.length;load.disabled=!api.notebook;
    const count=all.length?all.length+(all.length===1?' capture':' captures'):'';
    if(counts.textContent!==count)counts.textContent=count;
    const older=saved?.capture!=null?String(saved.capture):show.value,prevBase=base.value;
    const label=s=>s.n+' · Run '+runs.get(s.run)+' · '+s.name;
    show.replaceChildren(...all.map(x=>new Option(label(x),x.n)));
    if(older&&(!newest||saved)&&all.some(x=>String(x.n)===older))show.value=older;
    else if(all.length)show.value=String(all.at(-1).n);
    const active=all.find(x=>String(x.n)===show.value);
    const choices=all.filter(x=>x.n!==active?.n&&sameRun(x,active));
    base.replaceChildren(new Option('None',''),...choices.map(x=>new Option(label(x),x.n)));
    const preceding=choices.filter(x=>x.n<active?.n&&compareReadings(x,active).length).at(-1);
    if(latestComparison)base.value=preceding?String(preceding.n):'';
    else if(choices.some(x=>String(x.n)===prevBase))base.value=prevBase;
    base.disabled=!choices.length;
    controls.hidden=!all.length;wrap.hidden=meta.hidden=provenance.hidden=!active;table.replaceChildren();portRows.replaceChildren();
    plot.render(all,active,saved);
    if(!active){
      title.textContent='No recorded readings';
      context.hidden=true;return;
    }
    title.textContent=active.name+' · capture '+active.n;
    meta.textContent='Run '+runs.get(active.run)+' · Setup '+active.revision+' · '+(active.at?.replace('T',' ').replace(/\.\d{3}Z$/,' UTC')??'');
    const before=choices.find(x=>String(x.n)===base.value);
    const diffs=before?compareReadings(before,active):[];
    const delta=new Map(diffs.map(r=>[key(r),r.delta]));
    const previous=new Map((before?.rows??[]).map(r=>[key(r),r]));
    const phasePresent=active.rows.some(r=>r.phase!=null);
    context.hidden=!before;
    context.textContent=before?(diffs.length?'Capture '+active.n+' − capture '+before.n:'No matching readings. Check the probe connections and signal settings.'):'';
    const header=make('tr',make('thead',table));
    ['Instrument','Signal','Value','Unit',...(phasePresent?['Phase']:[]),...(before?['Baseline','Change']:[])].forEach(t=>head(header,t));
    const tbody=make('tbody',table);
    const origins=[...new Set(active.rows.map(r=>producerText(r.producer)))];
    producer.textContent=origins.length===1?origins[0]:'Build and model vary by reading.';
    for(const r of active.rows){
      const tr=make('tr',tbody),name=[r.instrument,r.channel].filter(Boolean).join(' '),id=make('th',tr,name);id.scope='row';
      cell(tr,r.mode+(r.frequency!=null?' · '+numeric(r.frequency)+' Hz':''));
      cell(tr,numeric(r.value));cell(tr,r.unit||'1');if(phasePresent)cell(tr,r.phase!=null?numeric(r.phase)+'°':'—');
      if(before){const change=delta.get(key(r));cell(tr,change==null?'—':numeric(previous.get(key(r))?.value));cell(tr,change==null?'—':(change>0?'+':'')+numeric(change));}
      const pr=make('tr',portRows);make('th',pr,name).scope='row';
      const leads=cell(pr,(r.binding??[]).map(([p,group])=>p+' → '+group.filter(k=>k!==r.instrument+'.'+p).join(', ')).join(' ; '));
      if(origins.length>1)make('p',leads,producerText(r.producer),'m24-note');
    }
  }
  file.addEventListener('change',async()=>{
    const f=file.files?.[0];file.value='';if(!f)return;
    try{
      if(f.size>NOTEBOOK_LIMIT)throw Error('This notebook file is too large.');
      const input=parseNotebook(await f.text());
      if(api.getCaptures().length&&!await askTo('Replace notebook','Replace the current notebook?','Save it first to keep these readings.'))return;
      api.notebook.replaceCaptures(input.captures);
      latestComparison=true;refresh(false,input.view);
      const count=input.captures.length;
      fileNotice('Opened '+count+(count===1?' capture.':' captures.')+' Bench unchanged.');
    }catch(error){fileNotice(error.message,true);}
  });
  show.addEventListener('change',()=>refresh());base.addEventListener('change',()=>{latestComparison=false;refresh()});
  return {open(anchor){latestComparison=true;refresh(true);open(anchor)},d};
}
function createGuide(){
  const help=modal('guide','Workbench guide');
  make('h3',help.body,'Build a circuit','m24-subtitle');
  const list=make('ol',help.body,null,'m24-steps');
  ['Open View → Equipment list and place a module in a rack bay.',
   'Select two terminals to connect a lead. Moving a module keeps its leads attached.',
   'Turn on bench power and read the meters.'].forEach(t=>make('li',list,t));
  make('h3',help.body,'Read and save','m24-subtitle');
  note(help.body,'Record readings in Tools → Data table. Use Save notebook to keep readings, setups and plot axes together. Export CSV keeps only the readings.');
  note(help.body,'Save bench keeps the circuit. Bench files open with power off. To open one, use File → Open bench or drop the file on the window.');
  note(help.body,'Use File → Export circuit drawing for SVG, LaTeX and PNG. Choose Print / PDF for a paper or PDF copy.');
  note(help.body,'Type values the way you write them: 4.7k, 4k7, 220n or 1.5e3.');
  make('h3',help.body,'Keyboard and pointer','m24-subtitle');
  const keys=[['Alt + F or F10','Enter the menu bar'],['← / →','Move between menus'],['↑ / ↓','Move through commands'],['Enter / Escape','Run a command / return to its menu'],['Ctrl + S / Ctrl + O','Save / open a bench'],['Ctrl + Enter','Turn bench power on or off'],['Ctrl + D','Duplicate the selected module'],['Ctrl + Z / Ctrl + Shift + Z','Undo / redo a board edit'],['Right-click','Commands for a module, lead or bay'],['+ / − / 0','On the board: zoom in / out / fit'],['R / Delete','On a module: rotate (free bench) / remove. Delete also removes a lead'],['Ctrl + wheel','Zoom the board around the pointer'],['Drag empty space','Pan across the board']];
  const dl=make('dl',help.body,null,'m24-keys');for(const [k,v] of keys){make('dt',dl,k);make('dd',dl,v)}
  note(help.body,'On macOS, use Command instead of Ctrl for file and history shortcuts. Galvani simulates circuits. It does not control lab equipment.');
  return help;
}
function worksheet(api){
  const {body,open}=modal('worksheet','Bench worksheet');
  const controls=make('div',body,null,'m24-actions');
  button(controls,'Print…',()=>window.print(),'m24-primary');
  const page=make('article',body,null,'m24-printpage');
  return {open(anchor){
    const s=api.getState();page.replaceChildren();make('p',page,'Bench worksheet','m24-sheet-caption');
    make('h3',page,s.name,'m24-sheet-title');
    note(page,[s.mode.toUpperCase()+(s.mode==='ac'?' · '+numeric(s.frequency)+' Hz':''),s.power?'Power on':'Power off',s.components.length+(s.components.length===1?' module':' modules'),s.wires.length+(s.wires.length===1?' lead':' leads')].join(' · '));
    if(isRack(s)){
      const grid=make('ol',page,null,'m24-rackplan');grid.setAttribute('aria-label','Rack bay assignments');
      for(const b of BAYS){
        const p=bayOf(s,b.i),li=make('li',grid);li.dataset.row=String(b.row);li.dataset.occupied=String(!!p);
        make('span',li,b.code);make('strong',li,p?p.id:'Empty');if(p)make('small',li,CATALOG[p.type]?.label??p.type);
      }
    }
    function block(label,fields,rows,empty){
      make('h4',page,label);if(!rows.length){note(page,empty);return;}
      const t=make('table',page);t.setAttribute('aria-label',label);
      const h=make('tr',make('thead',t));fields.forEach(n=>head(h,n));const b=make('tbody',t);for(const xs of rows){const tr=make('tr',b);xs.forEach(x=>cell(tr,x));}
    }
    const identifier=p=>p.id+' · '+(CATALOG[s.components.find(c=>c.id===p.id)?.type]?.pins?.find(x=>x.id===p.pin)?.label??p.pin);
    const settings=p=>{
      const fields=CATALOG[p.type]?.fields??[];
      if(p.type==='voltmeter')return p.params.loaded?'Input resistance: '+numeric(p.params.inputResistance/1e6)+' MΩ':'Ideal input';
      return fields.map(f=>{
        const val=p.params[f.key];
        if(f.type==='boolean')return f.label+': '+(val?'on':'off');
        return f.label+': '+numeric(val/(f.scale??1))+(f.unit?' '+f.unit:'');
      }).join(' · ')||'—';
    };
    block('Equipment',['ID','Module','Settings'],s.components.map(p=>[p.id,CATALOG[p.type]?.label??p.type,settings(p)]),'No modules on the bench.');
    block('Patch schedule',['Lead','From','To'],s.wires.map(w=>[w.id,identifier(w.from),identifier(w.to)]),'No leads connected.');
    open(anchor);
  }};
}
export function mountMenus24(api){
  const nav=$('menus24');if(!nav||nav.dataset.mounted)return;
  nav.dataset.mounted='true';nav.setAttribute('aria-label','Workbench commands');nav.setAttribute('role','menubar');
  const data=createNotebook(api),guide=createGuide(),sheet=worksheet(api);
  const trigger=id=>$(id)?.click();
  const select=() => api.getSelected?.();
  const enabled=id=>Boolean($(id)&&!$(id).disabled);
  function rail(id){
    const host=$(id);if(!host||host.hidden)return;
    const disclosure=host.querySelector('details');if(disclosure)disclosure.open=true;
    const focus=host.querySelector('summary,h2,h3')||host;
    if(!focus.matches('button,summary,[tabindex]'))focus.tabIndex=-1;
    focus.scrollIntoView({block:'nearest',inline:'nearest'});focus.focus({preventScroll:true});
  }
  // Set a command's name and its real action together. State-dependent items
  // reevaluate when their menu opens, rather than assuming a particular fixture.
  const cmd=(id,label,act,extra={})=>({id,label,act,...extra}), sep=null;
  const layouts=kind=>({radio:()=>api.getLayout()===kind});
  const lab=kind=>anchor=>api.openLab(kind,anchor);
  const table=anchor=>data.open(anchor);
  const menus=[
    ['File',[
      cmd('new','New bench…',()=>trigger('new-project')),
      cmd('open','Open bench…',()=>trigger('open-project'),{shortcut:'Ctrl O'}),
      cmd('save','Save bench',()=>trigger('save-project'),{shortcut:'Ctrl S'}),sep,
      cmd('schematic','Export circuit drawing…',anchor=>api.openDrawing(anchor)),
      cmd('print','Print worksheet…',anchor=>sheet.open(anchor))
    ]],
    ['Edit',[
      cmd('undo','Undo',()=>trigger('undo'),{ok:()=>enabled('undo'),shortcut:'Ctrl Z'}),
      cmd('redo','Redo',()=>trigger('redo'),{ok:()=>enabled('redo'),shortcut:'Ctrl Shift Z'}),sep,
      cmd('duplicate','Duplicate module',()=>api.duplicate(),{ok:()=>api.isModule(select()),shortcut:'Ctrl D'}),
      cmd('rotate','Rotate module',()=>api.rotate(),{ok:()=>api.isModule(select())&&api.getLayout()==='free',shortcut:'R',reason:'Modules rotate on the free bench only.'}),
      cmd('remove','Remove selection',()=>api.removeSelected(),{ok:()=>Boolean(select()),shortcut:'Del'}),
      cmd('clear','Remove all leads',()=>api.clearLeads(),{ok:()=>api.getState().wires.length>0})
    ]],
    ['View',[
      cmd('equipment','Equipment list',()=>api.selectEquipment()),sep,
      cmd('rack','3 × 3 rack',()=>api.setLayout('rack'),layouts('rack')),
      cmd('free','Free bench',()=>api.setLayout('free'),layouts('free')),sep,
      cmd('zoomin','Zoom in',()=>api.zoomBy(1.25),{shortcut:'+'}),cmd('zoomout','Zoom out',()=>api.zoomBy(.8),{shortcut:'−'}),cmd('fit','Fit bench',()=>api.fit(),{shortcut:'0'})
    ]],
    ['Instruments',[
      cmd('metering','Metering',()=>rail('instruments')),
      cmd('scope','Oscilloscope…',anchor=>api.openScope(anchor),{show:()=>typeof api.openScope==='function'}),
      cmd('phasor','Phasor analyzer…',anchor=>api.openPhasor(anchor),{show:()=>typeof api.openPhasor==='function'}),
      cmd('step','Step response…',lab('step')),
      cmd('spectrum','Spectrum analyzer…',anchor=>api.openAnalyzer(anchor)),
      cmd('synchroscope','Synchroscope…',anchor=>window.galvaniOpenSynchroscope(anchor),{show:()=>typeof window.galvaniOpenSynchroscope==='function'}),
      cmd('sweep','Frequency sweep',()=>rail('analysis'),{ok:()=>Boolean($('analysis')&&!$('analysis').hidden),reason:'Fit an oscilloscope first.'}),sep,
      cmd('relay','Relay capture…',lab('relay')),
      cmd('motor','Motor and dynamometer…',lab('motor'))
    ]],
    ['Tools',[
      cmd('parameter-sweep','Parameter sweep…',anchor=>api.openSweep(anchor),{show:()=>typeof api.openSweep==='function'}),
      cmd('table','Data table…',table),cmd('log','Measurement log',()=>rail('evidence')),cmd('inspect','Wiring inspector…',lab('connections')),
      cmd('fault','Troubleshooting',()=>rail('troubleshooting'))
    ]],
    ['Help',[cmd('guide','Workbench guide…',anchor=>guide.open(anchor))]]
  ];
  const popup=make('div',document.body,null,'m24-popup');popup.hidden=true;popup.id='m24-popup';popup.setAttribute('role','menu');
  const tabs=[];let current=-1,focusReturn=null;
  function setTab(i){tabs.forEach((el,idx)=>{el.tabIndex=idx===i?0:-1})}
  function place(){
    if(current<0)return;const rect=tabs[current].getBoundingClientRect();
    const pad=6,vw=document.documentElement.clientWidth,vh=window.innerHeight;
    if(rect.bottom<=0||rect.top>=vh){close();return;}
    const width=popup.offsetWidth,height=popup.scrollHeight+popup.offsetHeight-popup.clientHeight;
    const left=Math.max(pad,Math.min(rect.left,vw-width-pad));
    const below=vh-rect.bottom-pad,above=rect.top-pad;
    const down=height<=below||below>=above;
    const maxHeight=Math.max(0,down?below:above);
    popup.style.maxHeight=maxHeight+'px';
    popup.style.left=left+'px';
    popup.style.top=(down?rect.bottom:Math.max(pad,rect.top-Math.min(height,maxHeight)))+'px';
  }
  function close(restore=false){
    if(current<0)return;const was=tabs[current];current=-1;
    popup.hidden=true;popup.replaceChildren();tabs.forEach(t=>t.setAttribute('aria-expanded','false'));
    if(restore)was.focus({preventScroll:true});
  }
  function items(){return Array.from(popup.querySelectorAll('button:not(:disabled)'))}
  function focusItem(row){
    if(!row)return;
    row.focus({preventScroll:true});
    const edge=popup.getBoundingClientRect(),r=row.getBoundingClientRect();
    const top=edge.top+popup.clientTop,bottom=top+popup.clientHeight;
    if(r.top<top)popup.scrollTop+=r.top-top;
    else if(r.bottom>bottom)popup.scrollTop+=r.bottom-bottom;
  }
  function cycle(i){return (i+menus.length)%menus.length}
  function open(i,focus='first'){
    current=i;const a=tabs[i];setTab(i);
    tabs.forEach((t,n)=>t.setAttribute('aria-expanded',n===i?'true':'false'));
    popup.setAttribute('aria-labelledby',a.id);popup.replaceChildren();
    for(const c of menus[i][1]){
      if(!c){const line=make('div',popup,null,'m24-rule');line.setAttribute('role','separator');continue;}
      if(c.show&&!c.show())continue;
      const row=make('button',popup,null,'m24-item');
      if(c.id==='synchroscope')row.dataset.g24Synchroscope='';row.type='button';row.tabIndex=-1;
      row.dataset.command=c.id;row.setAttribute('role',c.radio?'menuitemradio':'menuitem');
      if(c.radio)row.setAttribute('aria-checked',String(c.radio()));
      const mark=make('span',row,null,'m24-state');mark.setAttribute('aria-hidden','true');
      if(c.radio&&c.radio())mark.classList.add('m24-checked');
      make('span',row,c.label);
      if(c.shortcut){const key=make('kbd',row,c.shortcut.replace('Ctrl',/Mac|iPad|iPhone/i.test(navigator.platform)?'⌘':'Ctrl').replaceAll(' ',' + '));key.setAttribute('aria-hidden','true')}
      row.disabled=Boolean(c.ok&&!c.ok());if(row.disabled&&c.reason)row.title=c.reason;
      row.addEventListener('click',()=>{close(true);c.act(a)});
    }
    popup.hidden=false;place();
    if(focus==='first')focusItem(items()[0]);
    if(focus==='last')focusItem(items().at(-1));
  }
  for(const [i,[name]] of menus.entries()){
    const tab=make('button',nav,name,'m24-tab');tabs.push(tab);tab.type='button';tab.id='m24-'+name.toLowerCase();tab.tabIndex=i===0?0:-1;
    tab.setAttribute('role','menuitem');tab.setAttribute('aria-haspopup','menu');tab.setAttribute('aria-controls',popup.id);tab.setAttribute('aria-expanded','false');
    tab.addEventListener('click',()=>{if(current===i)close(true);else open(i)});
    tab.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse'&&current>=0&&current!==i)open(i)});
    tab.addEventListener('keydown',e=>{
      const dir=e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0;
      if(dir||e.key==='Home'||e.key==='End'){
        e.preventDefault();const next=dir?cycle(i+dir):e.key==='Home'?0:tabs.length-1;close();setTab(next);tabs[next].focus();return;
      }
      if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();open(i,e.key==='ArrowDown'?'first':'last')}
    });
  }
  popup.addEventListener('keydown',e=>{
    const rows=items(),ix=rows.indexOf(document.activeElement);
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close(true);return}
    if(e.key==='Tab'){close(true);return;}
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();open(cycle(current+(e.key==='ArrowRight'?1:-1)));return}
    if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){
      e.preventDefault();const j=e.key==='Home'?0:e.key==='End'?rows.length-1:(ix+(e.key==='ArrowDown'?1:-1)+rows.length)%rows.length;
      focusItem(rows[j]);return;
    }
    if(e.key.length===1&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&e.key!==' '){
      const rotated=rows.slice(ix+1).concat(rows.slice(0,ix+1));
      const next=rotated.find(b=>b.querySelector('.m24-state+span')?.textContent.toLowerCase().startsWith(e.key.toLowerCase()));
      if(next){e.preventDefault();focusItem(next)}
    }
  });
  document.addEventListener('pointerdown',e=>{if(current>=0&&!nav.contains(e.target)&&!popup.contains(e.target))close()});
  document.addEventListener('focusin',e=>{if(current>=0&&!nav.contains(e.target)&&!popup.contains(e.target))close()});
  document.addEventListener('keydown',e=>{
    if(e.defaultPrevented||e.isComposing||document.querySelector('dialog[open]'))return;
    const k=e.key.toLowerCase(),typing=e.target.closest?.('input,textarea,select,[contenteditable=true]');
    if(k==='f10'&&!e.shiftKey){
      e.preventDefault();
      if(current>=0||nav.contains(document.activeElement)){close();const target=focusReturn?.isConnected?focusReturn:$('board');target?.focus();focusReturn=null}
      else{focusReturn=document.activeElement;setTab(0);tabs[0].focus()}return;
    }
    if(e.altKey&&!e.ctrlKey&&!e.metaKey&&!typing&&['f','e','v','i','t','h'].includes(k)){
      e.preventDefault();const i=['f','e','v','i','t','h'].indexOf(k);open(i);return;
    }
    if((e.ctrlKey||e.metaKey)&&!e.altKey&&!e.shiftKey&&k==='o'){e.preventDefault();close();trigger('open-project');return}
    if(k==='escape'&&nav.contains(document.activeElement)){close();if(focusReturn?.isConnected){focusReturn.focus();focusReturn=null}}
  });
  window.addEventListener('resize',place);window.addEventListener('scroll',e=>{if(current>=0&&!popup.contains(e.target))place()},true);
  return {openTable:table};
}
export const mountWorkbenchMenus=mountMenus24;
