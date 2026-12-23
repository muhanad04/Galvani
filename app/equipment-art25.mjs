// An equipment illustration is a physical reference, not an electrical model.
// These four reference plates never participate in solving, patching, or exports.
import {CATALOG} from './catalog.mjs';

const plates = Object.freeze({
  'induction-motor': {
    name:'Squirrel-cage induction motor', short:'Induction motor',
    markers:[[50,33,'Stator winding','Three-phase current in the windings creates a rotating magnetic field.'],[48,50,'Rotor','The field induces current in the rotor, producing torque.'],[85,55,'Output shaft','The shaft transmits torque to the load.']],
    caption:'Induction motor cutaway.',
    model:'Balanced three-phase operation. Housing, cooling and bearings are not simulated.',
    outputs:'Connect A, B and C to the supply. Read shaft speed and torque in Motor and dynamometer.'
  },
  'dc-source': {
    name:'Power-supply transformer', short:'Supply transformer',
    markers:[[50,15,'Laminated core','Thin steel sheets carry the changing magnetic flux.'],[48,51,'Copper winding','Insulated turns of wire surround the core.'],[60,71,'Insulating bobbin','The bobbin supports the winding and insulates it from the core.']],
    caption:'Transformer in a linear power supply.',
    model:'Ideal DC source. The transformer, rectifier and regulator are not simulated.',
    outputs:'Set the DC voltage between + and − in the inspector.'
  },
  'relay-coil': {
    name:'Electromagnetic relay', short:'Relay coil',
    markers:[[35,52,'Coil winding','Coil current creates a magnetic field.'],[43,28,'Armature','The magnetic field pulls this movable arm.'],[61,44,'Contact assembly','The armature opens or closes the contacts.']],
    caption:'Relay coil, armature and contacts.',
    model:'Coil resistance, inductance and a current threshold. Contact movement is not simulated.',
    outputs:'Both jacks connect to the coil, not the contacts.'
  },
  'load-bank': {
    name:'Switched resistor bank', short:'Resistor bank',
    markers:[[49,28,'Resistive element','Wire wound around a ceramic support dissipates power as heat.'],[81,47,'End connection','Branch current passes through this connection.'],[17,76,'Mounting frame','The frame holds the resistors in place.']],
    caption:'Three wirewound resistors.',
    model:'Three switched branches in parallel: 4.4 kΩ, 2.2 kΩ and 1.1 kΩ. Temperature is not simulated.'
  }
});

function el(tag,cls,text) {const node=document.createElement(tag);if(cls)node.className=cls;if(text!=null)node.textContent=text;return node;}
function makeButton(title,cls,cb) {const b=el('button',cls,title);b.type='button';b.addEventListener('click',cb);return b;}
function artwork(tag,cls,description) {const image=el(tag,cls);image.setAttribute('role','img');image.setAttribute('aria-label',description);return image;}
function openPlate(kind,id,entry,opener) {
  if(document.querySelector('dialog[open]'))return;
  const d=el('dialog','ge25-dialog');d.id='g25-equipment-plate';d.dataset.kind=kind;d.dataset.view='study';
  const head=el('header','ge25-head'),titles=el('div'),title=el('h2','',entry.name+' ('+id+')'),close=makeButton('Close','ge25-close',()=>d.close());
  title.id='ge25-title';d.setAttribute('aria-labelledby',title.id);
  titles.append(title);head.append(titles,close);
  const body=el('div','ge25-body'),stage=el('figure','ge25-stage'),surface=el('div','ge25-stage-frame'),
    pic=el('div','ge25-plate-art'),picture=artwork('span','ge25-art-desc',entry.name),
    cap=el('figcaption','ge25-cap'),markerButtons=[];
  pic.append(picture);surface.append(pic);
  let activeMarker=0;
  function showMarker(i) {
    activeMarker=i;
    markerButtons.forEach((b,n)=>b.setAttribute('aria-pressed',String(n===i)));
    const m=entry.markers[i];cap.replaceChildren(el('strong','',String(i+1)+'. '+m[2]+' '),document.createTextNode(m[3]));
  }
  entry.markers.forEach(([x,y,tag],i)=>{
    const b=makeButton(String(i+1),'ge25-marker',()=>showMarker(i));b.style.left=x+'%';b.style.top=y+'%';
    b.setAttribute('aria-label',String(i+1)+'. '+tag);b.title=tag;markerButtons.push(b);pic.append(b);
  });
  cap.setAttribute('aria-live','polite');
  const tabs=el('div','ge25-mode');tabs.setAttribute('role','group');tabs.setAttribute('aria-label','Equipment views');
  const study=makeButton(kind==='induction-motor'?'Cutaway':'Parts','',()=>setView('study')),overview=makeButton('Overview','',()=>setView('exterior'));
  function setView(view) {
    const physical=view==='study'; d.dataset.view=view;study.setAttribute('aria-pressed',String(physical));overview.setAttribute('aria-pressed',String(!physical));
    picture.setAttribute('aria-label',(physical?'Parts: ':'Exterior: ')+entry.name);
    for(const b of markerButtons)b.hidden=!physical;
    if(physical)showMarker(activeMarker);else cap.textContent=entry.short+'. Not to scale.';
  }
  tabs.append(study,overview);stage.append(tabs,surface,cap);
  const notes=el('section','ge25-notes');
  notes.append(el('h3','','Model'),el('p','',entry.model),el('h3','','Terminals'));
  const terminals=el('ul','ge25-pins');terminals.setAttribute('aria-label','Terminals on '+id);
  for(const pin of CATALOG[kind].pins)terminals.append(el('li','',pin.label));
  notes.append(terminals);
  if(entry.outputs)notes.append(el('p','ge25-pin-note',entry.outputs));
  body.append(stage,notes);d.append(head,body);document.body.append(d);setView('study');d.showModal();close.focus({preventScroll:true});
  // In a native modal Tab stays inside; Escape triggers a native cancel/close.
  d.addEventListener('close',()=>{d.remove();if(opener.isConnected)opener.focus({preventScroll:true});},{once:true});
  d.addEventListener('click',e=>{if(e.target===d){const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close();}});
}
export function renderEquipmentDetail25(part) {
  const entry=Object.prototype.hasOwnProperty.call(plates,part.type)?plates[part.type]:null;if(!entry)return null;
  const wrap=el('details','g24-cutaway ge25-preview');wrap.dataset.kind=part.type;
  const fig=el('figure'),image=artwork('span','ge25-photo',entry.name),btn=makeButton('Open equipment plate','ge25-view',()=>openPlate(part.type,part.id,entry,btn));
  const cap=el('figcaption','',entry.caption);
  fig.append(image,cap);
  wrap.append(el('summary','','Equipment detail'),fig,btn);return wrap;
}
