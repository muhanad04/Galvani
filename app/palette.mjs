import {CATALOG,CATEGORIES} from './catalog.mjs';

export const COMPONENT_MIME='application/x-galvani-component';
const svg=(content,viewBox='0 0 32 24')=>`<svg aria-hidden="true" focusable="false" viewBox="${viewBox}" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round">${content}</svg>`;
const line=d=>`<path d="${d}"/>`;
const circle=(x,y,r)=>`<circle cx="${x}" cy="${y}" r="${r}"/>`;
const meter=mark=>line('M2 12h5m18 0h5')+circle(16,12,8.25)+line(mark);
const ART={
  'dc-source':line('M2 12h8m0-6v12m4-9v6m4-9v12m4-9v6m0-3h8'),
  'ac-source':line('M2 12h5m18 0h5')+circle(16,12,8.25)+line('M10.5 12c2-5.5 3.6-5.5 5.5 0s3.5 5.5 5.5 0'),
  'three-phase-source':line('M3 3h26v18H3zM6 7q3-4 6 0t6 0m-12 5q3-4 6 0t6 0m-12 5q3-4 6 0t6 0'),
  'induction-motor':circle(16,12,8.4)+line('M2 9h6M2 12h5.6M2 15h6m16-3h6m-18 4V8l4 5 4-5v8'),
  transformer:line('M3 4h7m0 0c5 0 5 5 0 5 5 0 5 6 0 6 5 0 5 5 0 5H3M29 4h-7m0 0c-5 0-5 5 0 5-5 0-5 6 0 6-5 0-5 5 0 5h7M15 3v18m2-18v18'),
  resistor:line('M2 12h5l2-4 3.4 8 3.6-8 3.6 8 3.4-8 2 4h5'),
  'load-bank':line('M5 5h14v14H5zm3 3v8m4-8v8m4-8v8M7 11h2m2 2h2m2-2h2'),
  wattmeter:line('M3 5h18v14H3zM6 9l2 6 2-3 2 3 2-6m2 6h2'),
  capacitor:line('M2 12h10m0-7v14m7-14v14m0-7h11'),
  inductor:line('M2 15h3c0-8 5.5-8 5.5 0 0-8 5.5-8 5.5 0 0-8 5.5-8 5.5 0 0-8 5.5-8 5.5 0h3'),
  'relay-coil':line('M3 12h5V6h16v12H8v-6m16 0h5M11 14l10-4'),
  switch:line('M2 16h5.3m2.8-1.5L23 6m2.2 10H30')+circle(9,16,1.7)+circle(23.5,16,1.7),
  ground:line('M16 3v10m-9 0h18m-15 4h12m-9 4h6'),
  voltmeter:meter('M12.8 8.4l3.2 7.5 3.2-7.5'),
  ammeter:meter('M12.7 15.8l3.3-8 3.3 8m-5.4-2.8h4.2'),
  scope:line('M3.5 3.5h25v16h-25zM6 12h5l2-4 3 8 3-9 2 5h5m-14 10h8'),
};
const SEARCH=svg(circle(6.7,6.7,4.4)+line('M10 10l4 4'),'0 0 16 16');
const CROSS=svg(line('M4 4l8 8m-8 0 8-8'),'0 0 16 16');
const PLUS=svg(line('M8 3v10M3 8h10'),'0 0 16 16');
export const equipmentIcon=type=>svg(ART[type]);
const norm=s=>String(s).normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
const searchable=Object.fromEntries(Object.entries(CATALOG).map(([type,e])=>[type,norm([type,e.label,e.category,e.prefix,e.keywords].join(' '))]));
export function matchesEquipment(type,query) {
  if(!(type in CATALOG) || !Object.hasOwn(searchable,type)) return false;
  const q=norm(query.replace(/[ΩΩ]/g,' ohm ').replace(/[µμ]f/ig,' uf '));
  if(!q) return !query.trim();
  return q.split(/\s+/).every(word=>searchable[type].includes(word));
}

// Never remount the list on a state tick: dragging, focused buttons, and typing
// continue uninterrupted even while the rest of the bench is being updated.
export function mountPalette(host,actions) {
  const root=document.createElement('div');
  root.className='gv-palette';
  const groups=CATEGORIES.map(category=>{
    const items=Object.entries(CATALOG).filter(([,c])=>c.category===category).map(([type,c])=>
      `<li class="gv-palette-item" data-kind="${type}">
        <button class="gv-palette-arm" type="button" draggable="true" aria-pressed="false" aria-label="Place ${c.label}" title="Choose where to place ${c.label}">
          <span class="gv-palette-symbol">${svg(ART[type])}</span><span>${c.label}</span>
        </button>
        <button class="gv-palette-add" type="button" aria-label="Add ${c.label} to board" title="Add ${c.label} to board">${PLUS}</button>
      </li>`).join('');
    return `<section class="gv-palette-group"><h3>${category}</h3><ul>${items}</ul></section>`;
  }).join('');
  root.innerHTML=`<div class="gv-palette-filter"><span>${SEARCH}</span><input type="search" aria-label="Search equipment" placeholder="Search" autocomplete="off" spellcheck="false" /><button type="button" class="gv-palette-clear" aria-label="Clear equipment search" title="Clear search" hidden>${CROSS}</button></div>
    <div class="gv-palette-scroll">${groups}<p class="gv-palette-empty" hidden>No matching equipment.</p></div>
    <span class="gv-palette-sr" role="status" aria-live="polite" aria-atomic="true"></span>`;
  host.replaceChildren(root);
  const input=root.querySelector('input'), clear=root.querySelector('.gv-palette-clear');
  const rows=[...root.querySelectorAll('[data-kind]')], sections=[...root.querySelectorAll('section')];
  const empty=root.querySelector('.gv-palette-empty'),status=root.querySelector('[role="status"]');
  const filter=()=>{
    let count=0;
    for(const el of rows) {el.hidden=!matchesEquipment(el.dataset.kind,input.value);if(!el.hidden)count++;}
    for(const group of sections)group.hidden=!group.querySelector('li:not([hidden])');
    clear.hidden=!input.value;
    empty.hidden=!!count;
    status.textContent=input.value?`${count} matching module${count===1?'':'s'}.`:'';
  };
  const reset=()=>{input.value='';filter();input.focus();};
  input.addEventListener('input',filter);
  input.addEventListener('keydown',ev=>{if(ev.key==='Escape' && input.value){ev.preventDefault();ev.stopPropagation();reset();}});
  clear.addEventListener('click',reset);
  root.addEventListener('click',ev=>{
    const btn=ev.target.closest('button'),row=btn?.closest('[data-kind]');
    if(!row || !root.contains(row))return;
    const type=row.dataset.kind;
    if(btn.matches('.gv-palette-add'))actions.add(type);
    else if(btn.matches('.gv-palette-arm'))actions.arm(type);
  });
  root.addEventListener('dragstart',ev=>{
    const btn=ev.target.closest('.gv-palette-arm');
    if(!btn || !ev.dataTransfer)return;
    const type=btn.closest('[data-kind]').dataset.kind;
    ev.dataTransfer.setData(COMPONENT_MIME,type);
    ev.dataTransfer.setData('text/plain',type);
    ev.dataTransfer.effectAllowed='copy';
  });
  let current=null;
  return {render({placeType=null}={}){
    if(placeType===current)return;
    current=placeType;
    for(const row of rows){
      const on=row.dataset.kind===placeType;
      row.classList.toggle('gv-palette-selected',on);
      row.querySelector('.gv-palette-arm').setAttribute('aria-pressed',String(on));
    }
  }};
}
