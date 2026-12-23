// Right-click (or Shift+F10 / the Menu key) on the patchboard. Uses the menu bar's
// item styling. The element exists only while the menu is open.
let close=null;
export function openContextMenu(event,commands,label){
  close?.();
  const list=commands.filter((c,i,all)=>c||(i>0&&i<all.length-1&&all[i-1]));
  if(!list.some(Boolean))return;
  event.preventDefault();
  const origin=document.activeElement;
  const menu=document.createElement('div');
  menu.className='m24-popup board-menu';menu.setAttribute('role','menu');menu.setAttribute('aria-label',label);
  for(const c of list){
    if(!c){const rule=document.createElement('div');rule.className='m24-rule';rule.setAttribute('role','separator');menu.append(rule);continue;}
    const row=document.createElement('button');row.type='button';row.className='m24-item';row.tabIndex=-1;
    row.setAttribute('role','menuitem');row.dataset.boardCommand=c.id;row.disabled=c.enabled===false;
    const pad=document.createElement('span'),name=document.createElement('span');name.textContent=c.label;row.append(pad,name);
    if(c.shortcut){const key=document.createElement('kbd');key.textContent=c.shortcut;key.setAttribute('aria-hidden','true');row.append(key);}
    row.addEventListener('click',()=>{dismiss(true);c.act();});
    menu.append(row);
  }
  document.body.append(menu);
  // The keyboard reports no pointer position: hang the menu off the focused item.
  const r=event.target.getBoundingClientRect?.(),byKey=event.button!==2&&r;
  const x=byKey?r.left+Math.min(24,r.width/2):event.clientX,y=byKey?r.top+Math.min(24,r.height/2):event.clientY;
  menu.style.left=Math.max(6,Math.min(x,innerWidth-menu.offsetWidth-6))+'px';
  menu.style.top=Math.max(6,Math.min(y,innerHeight-menu.offsetHeight-6))+'px';
  const rows=()=>[...menu.querySelectorAll('button:not(:disabled)')];
  function dismiss(restore=false){
    if(!close)return;close=null;menu.remove();
    removeEventListener('pointerdown',outside,true);removeEventListener('blur',lost);
    removeEventListener('resize',lost);removeEventListener('wheel',outside,true);
    if(restore&&origin?.isConnected)origin.focus({preventScroll:true});
  }
  const outside=e=>{if(!menu.contains(e.target))dismiss();},lost=()=>dismiss();
  menu.addEventListener('contextmenu',e=>e.preventDefault());
  menu.addEventListener('keydown',e=>{
    const all=rows(),i=all.indexOf(document.activeElement);
    const next={ArrowDown:i+1,ArrowUp:i-1+all.length,Home:0,End:all.length-1}[e.key];
    if(next!==undefined){e.preventDefault();all[next%all.length].focus();}
    else if(e.key==='Escape'||e.key==='Tab'){e.preventDefault();dismiss(true);}
    e.stopPropagation();
  });
  addEventListener('pointerdown',outside,true);addEventListener('wheel',outside,true);
  addEventListener('blur',lost);addEventListener('resize',lost);
  close=dismiss;rows()[0]?.focus({preventScroll:true});
}
