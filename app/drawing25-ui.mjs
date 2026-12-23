/* A local, read-only engineering drawing desk. The preview, downloaded SVG,
   bitmap and printed figure all use exactly one serialized vector drawing. */
import {layoutSchematic,renderSVG} from './schematic25-layout.mjs';
import {circuitTikz} from './circuitikz25.mjs';
import {printSheets} from './schematic25-print.mjs';

const put=(parent,element,text,cls)=>{
  const n=document.createElement(element);if(text!=null)n.textContent=text;if(cls)n.className=cls;parent?.append(n);return n;
};
const button=(parent,text,onClick,cls)=>{
  const b=put(parent,'button',text,cls);b.type='button';b.addEventListener('click',onClick);return b;
};
function sendFile(filename,blob){
  const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=filename;
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);
}
export function drawingFileStem(title){
  // Unicode names stay recognizable. Trim reserved separators and Windows device names.
  const s=String(title||'').normalize('NFC').replace(/[^\p{L}\p{N}_ -]/gu,' ').trim().replace(/\s+/g,'-').slice(0,76);
  return 'Galvani-'+(s||'Circuit');
}
export function mountDrawing25(getState){
  let s=null,scene=null,xml='',source=null,actual=false,overview=false,epoch=0,preparedState=null,preparedNotation=null;
  const dialog=put(document.body,'dialog',null,'g25-drawing');dialog.id='g25-drawing';dialog.setAttribute('aria-labelledby','g25-draw-heading');
  const top=put(dialog,'header',null,'g25-draw-head'),info=put(top,'div');
  const heading=put(info,'h2','Circuit drawing');heading.id='g25-draw-heading';heading.tabIndex=-1;
  button(top,'Close',()=>dialog.close(),'g25-close').setAttribute('aria-label','Close circuit drawing');
  const grid=put(dialog,'div',null,'g25-draw-grid');
  const left=put(grid,'div',null,'g25-canvas-column'),bar=put(left,'div',null,'g25-draw-bar');
  const indicator=put(bar,'span',null,'g25-preview-label');
  const viewButtons=put(bar,'div',null,'g25-preview-actions');
  const overviewButton=button(viewButtons,'Entire drawing',()=>{overview=!overview;actual=false;size();},'g26-overview');
  const zoom=button(viewButtons,'Actual size',()=>{actual=!actual;overview=false;size();},'g25-zoom');
  const stage=put(left,'div',null,'g25-draw-stage');stage.tabIndex=0;stage.setAttribute('role','region');stage.setAttribute('aria-label','Drawing preview. Use the arrow keys to scroll.');
  const img=put(stage,'img',null,'g25-sheet-image');img.draggable=false;
  const empty=put(stage,'div',null,'g25-empty');
  put(empty,'h3','No equipment on the bench');put(empty,'p','Add a module or open a bench file.');
  const side=put(grid,'aside',null,'g25-draw-side');side.setAttribute('aria-label','Drawing options and export');
  const project=put(side,'strong','','g25-project-label'),stats=put(side,'p','','g25-draw-counts');
  const label=put(side,'label','Resistor symbols','g25-label');label.htmlFor='g25-symbols';
  const notation=put(side,'select');notation.id='g25-symbols';notation.append(new Option('Rectangle (IEC style)','iec'),new Option('Zigzag (US style)','ansi'));
  notation.addEventListener('change',draw);
  const details=put(side,'details',null,'g25-net-details');
  const summary=put(details,'summary','Connections');const schedule=put(details,'dl',null,'g25-net-schedule');
  const footer=put(dialog,'footer',null,'g25-draw-footer');
  const actions=put(footer,'div',null,'g25-export-actions');
  const status=put(footer,'span','','g25-draw-status');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  const printArea=put(dialog,'div',null,'g25-print-pages');printArea.setAttribute('aria-hidden','true');
  const downloads={};
  const notice=text=>{status.textContent=text};
  const saveButton=(format,label,error,action)=>{
    const b=button(actions,label,async()=>{
      if(!scene||scene.layout==='empty')return;
      const token=epoch;notice('');
      try{await action()}catch{if(token===epoch&&dialog.open)notice(error)}
    },format==='svg'?'g25-export-main':'');
    b.dataset.drawOutput=format;downloads[format]=b;return b;
  };
  const name=()=>drawingFileStem(s.name),svgBlob=()=>new Blob([xml],{type:'image/svg+xml;charset=utf-8'});
  saveButton('svg','Download SVG','Could not export SVG. Reopen the drawing and try again.',()=>sendFile(name()+'.svg',svgBlob()));
  saveButton('tex','Download LaTeX','Could not export LaTeX. Try SVG.',()=>{
    sendFile(name()+'.tex',new Blob([circuitTikz(scene)],{type:'text/plain;charset=utf-8'}));
  }).title='Compile the .tex file with pdfLaTeX and CircuiTikZ';
  saveButton('png','Download PNG','Could not export PNG. Try SVG.',async()=>{
    const token=epoch,stem=name();await img.decode();if(token!==epoch||!dialog.open)return;
    const scale=Math.min(3,8192/Math.max(scene.width,scene.height),Math.sqrt(16000000/(scene.width*scene.height)));
    const cv=document.createElement('canvas');cv.width=Math.max(1,Math.round(scene.width*scale));cv.height=Math.max(1,Math.round(scene.height*scale));
    const ctx=cv.getContext('2d');if(!ctx)throw new Error('Canvas unavailable.');
    ctx.fillStyle='white';ctx.fillRect(0,0,cv.width,cv.height);ctx.drawImage(img,0,0,cv.width,cv.height);
    const blob=await new Promise(r=>cv.toBlob(r,'image/png'));if(token!==epoch||!dialog.open)return;
    if(!blob)throw new Error('Cannot encode PNG.');
    sendFile(stem+'.png',blob);
  });
  saveButton('print','Print / PDF','Could not print the drawing. Download SVG to print it instead.',async()=>{const id=epoch;await Promise.all(Array.from(printArea.querySelectorAll('img'),p=>p.decode()));if(id===epoch&&dialog.open)window.print();}).title='Open the print dialog and select Save as PDF';
  function size(){
    const terminal=scene?.layout==='net-labels';
    stage.dataset.actual=String(actual);stage.dataset.readable=String(terminal&&!actual&&!overview);
    stage.scrollTop=0;stage.scrollLeft=0;img.style.setProperty('--g25-width',(scene?.width??600)+'px');
    overviewButton.hidden=!terminal;
    overviewButton.textContent=overview?'Read labels':'Entire drawing';
    overviewButton.setAttribute('aria-pressed',String(overview));
    zoom.textContent=actual?(terminal?'Read labels':'Fit drawing'):'Actual size';zoom.setAttribute('aria-pressed',String(actual));
  }
  function draw(){
    epoch++;actual=false;overview=false;details.open=false;
    // The immutable board object and selected notation uniquely identify the preview.
    if(scene&&s===preparedState&&notation.value===preparedNotation){size();notice('');return;}
    schedule.replaceChildren();
    scene=layoutSchematic(s,{notation:notation.value});const none=scene.layout==='empty';
    const connected=scene.nets.filter(n=>n.patched!==false&&n.terminals.length>1);
    const dangling=scene.nets.filter(n=>n.patched===false||n.terminals.length===1);
    const ncmp=scene.components.length;
    project.textContent=s.name||'Untitled bench';
    stats.textContent=none?'':ncmp+' module'+(ncmp!==1?'s':'')+', '+connected.length+' connected net'+(connected.length!==1?'s':'')+', '+s.wires.length+' patch lead'+(s.wires.length!==1?'s':'');
    bar.hidden=none;
    indicator.textContent=none?'':scene.layout==='net-labels'?'Terminal diagram':'Schematic';
    summary.textContent='Connections'+(dangling.length?' ('+dangling.length+' open)':'');
    // No-connect symbols imply intent; unpatched is a statement about wiring only.
    for(const n of [...connected,...dangling]){
      const isSingle=n.terminals.length===1;
      put(schedule,'dt',isSingle?'Open':String(n.id));put(schedule,'dd',n.terminals.map(p=>p.id+' · '+p.pin).join('  /  '));
    }
    details.hidden=none;empty.hidden=!none;img.hidden=none;stage.tabIndex=none?-1:0;notation.disabled=none;
    for(const b of Object.values(downloads))b.disabled=none;
    printArea.replaceChildren();
    if(none){xml='';img.removeAttribute('src');img.alt='';}
    else{xml=renderSVG(scene);img.alt=(scene.layout==='net-labels'?'Terminal diagram: ':'Schematic: ')+(s.name||'Untitled bench');
      const dataUrl=text=>'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(text);
      img.src=dataUrl(xml);
      for(const sheet of printSheets(scene)){
        const page=put(printArea,'div',null,'g25-print-figure');const graphic=put(page,'img');
        graphic.src=sheet===scene?img.src:dataUrl(renderSVG(sheet));graphic.alt='';
      }
    }
    preparedState=s;preparedNotation=notation.value;
    size();notice('');
  }
  dialog.addEventListener('close',()=>{epoch++;if(source?.isConnected)source.focus({preventScroll:true});});
  return {open(anchor){
    source=anchor; s=getState();
    draw();if(!dialog.open)dialog.showModal();heading.focus({preventScroll:true});
  }};
}
