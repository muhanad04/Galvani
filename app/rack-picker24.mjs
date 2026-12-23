import {CATALOG,CATEGORIES} from './catalog.mjs';
import {BAYS,fitsBay} from './rack24.mjs';
import {equipmentIcon,matchesEquipment} from './palette.mjs';
export function mountBayPicker(onAdd){
 const d=document.createElement('dialog');d.id='g24-bay-picker';d.className='g24-picker';
 d.setAttribute('aria-labelledby','g24-bay-heading');document.body.append(d);
 d.innerHTML='<header><div><h2 id="g24-bay-heading">Install module</h2></div><button type="button" aria-label="Close equipment picker">Close</button></header><p class="g24-bay-hint"></p><label class="g24-search">Search equipment<input type="search"></label><div class="g24-pick-list"></div>';
 const input=d.querySelector('input'),list=d.querySelector('.g24-pick-list'),hint=d.querySelector('p');let slot=null,anchor=null,placed=null;
 hint.id='g24-bay-hint';d.setAttribute('aria-describedby',hint.id);
 d.querySelector('header button').addEventListener('click',()=>d.close());d.addEventListener('click',e=>{if(e.target===d){let r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close();}});
 function filter(){list.replaceChildren();let count=0;for(const cat of CATEGORIES){const items=Object.entries(CATALOG).filter(([type,c])=>c.category===cat&&fitsBay(type,slot)&&matchesEquipment(type,input.value));if(!items.length)continue;
  const h=document.createElement('h3');h.textContent=cat;list.append(h);
  for(const [type,c]of items){const b=document.createElement('button');b.type='button';b.dataset.pickKind=type;const n=document.createElement('span');n.textContent=c.label;const p=document.createElement('small');p.textContent=c.pins.length+' '+(c.pins.length===1?'terminal':'terminals');const icon=document.createElement('i');icon.className='g24-pick-icon';icon.innerHTML=equipmentIcon(type);b.append(icon,n,p);b.addEventListener('click',()=>{placed=onAdd(type,slot);d.close()});list.append(b);count++;}
 }if(!count){const p=document.createElement('p');p.textContent='No matching equipment.';list.append(p);}}
 input.addEventListener('input',filter);
 input.addEventListener('keydown',e=>{if(e.key==='Enter'&&input.value.trim()){e.preventDefault();list.querySelector('button')?.click();}});
d.addEventListener('close',()=>{const target=placed?document.querySelector('.gb-module[data-component-id="'+placed+'"] .gb-handle'):anchor;target?.focus({preventScroll:true});placed=null;});
 return {open(i,trigger){slot=i;anchor=trigger;placed=null;input.value='';const b=BAYS[i];d.querySelector('h2').textContent='Install in bay '+b.code;hint.textContent=b.row===1?'Half-height modules only.':'';hint.hidden=!hint.textContent;filter();d.showModal();input.focus();}};
}
