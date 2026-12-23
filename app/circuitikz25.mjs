import {GALVANI_VERSION} from './version.mjs';
// Standalone paper figure, not a SPICE netlist. SVG and TeX share one layout scene.
// Every string from a bench passes through a text encoder, never into a TeX key/name.
const specials=Object.freeze({
  '\\':'{\\ttfamily\\char92{}}','{':'{\\ttfamily\\char123{}}','}':'{\\ttfamily\\char125{}}','$':'{\\ttfamily\\char36{}}','&':'\\&',
  '#':'\\#','_':'{\\ttfamily\\char95{}}','%':'\\%','~':'{\\ttfamily\\char126{}}','^':'{\\ttfamily\\char94{}}',
  '<':'{\\ttfamily\\char60{}}','>':'{\\ttfamily\\char62{}}','|':'{\\ttfamily\\char124{}}',
  'Ω':'\\ensuremath{\\Omega}','Ω':'\\ensuremath{\\Omega}','µ':'\\ensuremath{\\mu}','μ':'\\ensuremath{\\mu}',
  'Δ':'\\ensuremath{\\Delta}','δ':'\\ensuremath{\\delta}','φ':'\\ensuremath{\\varphi}',
  'θ':'\\ensuremath{\\theta}','π':'\\ensuremath{\\pi}','τ':'\\ensuremath{\\tau}',
  '∠':'\\ensuremath{\\angle}','°':'\\ensuremath{^{\\circ}}','−':'\\ensuremath{-}',
  '±':'\\ensuremath{\\pm}','×':'\\ensuremath{\\times}','÷':'\\ensuremath{\\div}',
  '≤':'\\ensuremath{\\leq}','≥':'\\ensuremath{\\geq}','≈':'\\ensuremath{\\approx}',
  '→':'\\ensuremath{\\rightarrow}','←':'\\ensuremath{\\leftarrow}','↔':'\\ensuremath{\\leftrightarrow}',
  '∞':'\\ensuremath{\\infty}','·':'\\ensuremath{\\cdot}','•':'\\ensuremath{\\bullet}',
  '…':'\\ldots{}','–':'--','—':'---','’':"'",'‘':"`",'“':"``",'”':"''",
  ' ':'\\,',' ':'\\,',' ':'~','√':'\\ensuremath{\\surd}',
});
const accents=Object.freeze({'\u0300':'`','\u0301':"'",'\u0302':'^','\u0303':'~','\u0304':'=','\u0306':'u','\u0307':'.','\u0308':'"','\u030a':'r','\u030b':'H','\u030c':'v','\u0327':'c','\u0328':'k'});
const letters=Object.freeze({'ß':'ss','æ':'ae','Æ':'AE','œ':'oe','Œ':'OE','ø':'o','Ø':'O','ł':'l','Ł':'L','ı':'i'});
export function escapeCircuitText(text){
  const input=String(text??'').normalize('NFC');
  return Array.from(input).map(ch=>{
    if(Object.hasOwn(specials,ch)) return specials[ch];
    const n=ch.codePointAt(0);
    if(ch===' '||(n<=0x1f)||(n>=0x7f&&n<=0x9f)||ch==='\u2028'||ch==='\u2029') return ' ';
    // Disallow invisible direction/control characters from changing displayed labels.
    if(/\p{Cf}/u.test(ch))return '';
    if(n>=0x20&&n<=0x7e)return ch;
    if(Object.hasOwn(letters,ch))return '\\'+letters[ch]+'{}';
    const decomp=[...ch.normalize('NFD')];
    if(decomp.length===2 && /^[A-Za-z]$/.test(decomp[0]) && accents[decomp[1]])
      return '\\'+accents[decomp[1]]+'{'+(decomp[0]==='i'?'\\i':decomp[0])+'}';
    return '\\GalvGlyph{'+n.toString(16).toUpperCase().padStart(4,'0')+'}';
  }).join('');
}
const comment = value => Array.from(String(value??'')).map(ch=>/^[A-Za-z0-9 ./_+():=-]$/.test(ch)?ch:'[U+'+ch.codePointAt(0).toString(16).toUpperCase()+']').join('');
const num = value=>{if(typeof value!=='number'||!Number.isFinite(value))throw new TypeError('Invalid schematic coordinate.');const x=Number(value.toFixed(3));return String(x===0?0:x);};
const inkFor = role=> ['muted','small','rule','tag','panel'].includes(role)?'gvsecondary':'gvink';
const nativeKind = p => ({resistor:'R',capacitor:'C',inductor:'L',switch:p.closed===true?'cute closed switch':'cute open switch'})[p.kind];
function axis(p){const a=p.from??[p.x1,p.y1],b=p.to??[p.x2,p.y2];return [a,b];}
export function circuitTikz(scene,options={}){
  if(!scene||!Array.isArray(scene.items)||!(scene.width>0)||!(scene.height>0))throw new TypeError('A Galvani schematic layout is required.');
  const u=Math.min(0.75,549/scene.width,12000/Math.max(scene.width,scene.height));
  const unit=n=>num(n*u);
  const point=(x,y)=>'('+unit(x)+','+unit(-y)+')';
  const notation=options.notation||scene.notation||scene.placements?.find(p=>p.notation)?.notation||'iec';
  const thickness=num(Math.max(0.18,1.85*u)), fine=num(Math.max(0.16,1.0*u));
  const width=unit(scene.width),height=unit(scene.height);
  const out=[
    '% Galvani '+GALVANI_VERSION+' circuit drawing (UTF-8).',
    '% Compile: pdflatex -no-shell-escape schematic.tex  (or lualatex / xelatex).',
    '% Requires the standalone, TikZ, iftex, and CircuiTikZ packages. No figure assets needed.',
    '% Resistors, capacitors, inductors and switches use CircuiTikZ symbols. Other marks use TikZ paths.',
    '% Coordinates are in big points. Ground marks the bench reference, not protective earth.',
    '% Named port coordinates locate bipoles. The net list records patch connections.',
    '% pdfLaTeX shows unsupported characters as Unicode codes, such as [U+0627].',
    '% For those labels, use LuaLaTeX or XeLaTeX with a font that supports the script and its shaping.',
    '\\documentclass[border=2.5mm]{standalone}',
    '\\usepackage{iftex}',
    '\\ifPDFTeX\\IfFileExists{lmodern.sty}{\\usepackage[T1]{fontenc}\\usepackage{lmodern}}{}\\else\\usepackage{fontspec}\\fi',
    '\\usepackage{circuitikz}',
    '\\newcommand*{\\GalvGlyph}[1]{\\ifPDFTeX{\\ttfamily[U+#1]}\\else\\char"#1\\relax\\fi}',
    '\\definecolor{gvink}{HTML}{18232B}','\\definecolor{gvsecondary}{HTML}{52616A}',
    '\\definecolor{gvpanel}{HTML}{F6F8F8}','\\definecolor{gvrule}{HTML}{9AA6AC}',
    '\\begin{document}','\\sffamily',
    '\\begin{circuitikz}[x=1bp,y=1bp,'+(notation==='ansi'?'american resistors':'european resistors')+',american inductors,line cap=round,line join=round]',
    '\\tikzset{gvwire/.style={draw=gvink,line width='+thickness+'bp},gvsymbol/.style={draw=gvink,line width='+thickness+'bp},gvrule/.style={draw=gvrule,line width='+fine+'bp}}',
    '\\path[use as bounding box] (0,0) rectangle ('+width+',-'+height+');',
    '% Net membership uses actual patch leads. Separate singleton terminals are not shorted.',
  ];
  for(const s of scene.threePhaseSources||[]){
    const frequency=s.frequencyHz===null?'inactive':String(s.frequencyHz)+' Hz';
    out.push('% Three-phase source '+comment(s.id)+': '+comment(s.lineLineRms)+' V L-L RMS; '+comment(s.sequence)+'; '+comment(frequency)+'; '+comment(s.mode)+'; '+comment(s.basis)+'; A B C only, no neutral terminal.');
  }
  for(const net of scene.nets||[]){
    const pins=(net.terminals||[]).map(p=>typeof p==='string'?p:(p.id??p.componentId??p.component??'')+':'+(p.pin??p.pinId??''));
    out.push('% net '+comment(net.id)+' = '+pins.map(comment).join(', '));
  }
  const native=new Map(),done=new Set();let next=0;
  for(const p of scene.placements||[]){
    const name=nativeKind(p), [a,b]=axis(p);
    if(!name||p.key==null||!a.concat(b).every(Number.isFinite)||Math.hypot(b[0]-a[0],b[1]-a[1])<1)continue;
    native.set(p.key,{p,name,a,b,id:++next});
  }
  function symbol(v){
    const {p,name,a,b,id}=v;
    const segment=Math.hypot(b[0]-a[0],b[1]-a[1]);
    // CircuiTikZ uses a different width/height factor per bipole. Size each to
    // the SVG body, not the pin span, so capacitor plates do not hit its value.
    const nominal={resistor:47.5,capacitor:35,inductor:49,switch:49}[p.kind];
    const len=unit(Math.min(nominal,segment*0.80));
    out.push('% '+comment(p.id)+'  '+comment(p.fromPin)+' ('+comment(p.fromNet)+') -> '+comment(p.toPin)+' ('+comment(p.toNet)+')',
    '\\coordinate (gvc'+id+'a) at '+point(...a)+';','\\coordinate (gvc'+id+'b) at '+point(...b)+';',
    '\\draw[gvsymbol] (gvc'+id+'a) to['+name+',bipoles/length='+len+'bp] (gvc'+id+'b);');
  }
  for(const i of scene.items){
    if(i.symbolKey!=null && native.has(i.symbolKey)){
      if(!done.has(i.symbolKey)){symbol(native.get(i.symbolKey));done.add(i.symbolKey);}
      continue;
    }
    const {role='',kind}=i;
    const style=role==='wire'?'gvwire':role==='rule'||role==='panel'?'gvrule':'gvsymbol';
    switch(kind){
      case 'line':out.push('\\draw['+style+'] '+point(i.x1,i.y1)+' -- '+point(i.x2,i.y2)+';');break;
      case 'poly':{
        if(!Array.isArray(i.points)||i.points.length<2)break;
        out.push('\\draw['+style+(i.closed?',fill=white':'')+'] '+i.points.map(p=>point(...p)).join(' -- ')+(i.closed?' -- cycle':'')+';');break;
      }
      case 'circle':{
        const fill=role==='junction'?'fill=gvink':'fill=white';
        out.push('\\draw['+style+','+fill+'] '+point(i.x,i.y)+' circle[radius='+unit(i.r)+'bp];');break;
      }
      case 'rect':{
        const styleR=role==='paper'?'draw=none,fill=white':role==='panel'?'gvrule,fill=gvpanel':style+',fill=white';
        out.push('\\path['+styleR+'] '+point(i.x,i.y)+' rectangle '+point(i.x+i.w,i.y+i.h)+';');break;
      }
      case 'text':{
        const ac={start:'base west',middle:'base',end:'base east'}[i.anchor]||'base west';
        const fs=num(Math.max(1.0,(i.size??14)*u)),ls=num(Number(fs)*1.15);
        const heavy=role==='title'||role==='tag'||role==='ink'||role==='heading'?'\\bfseries':'';
        out.push('\\node[outer sep=0pt,inner sep=0pt,anchor='+ac+',text='+inkFor(role)+',font={\\sffamily'+heavy+'\\fontsize{'+fs+'bp}{'+ls+'bp}\\selectfont}] at '+point(i.x,i.y)+' {'+escapeCircuitText(i.text)+'};');break;
      }
      default:throw new TypeError('Unsupported drawing primitive: '+String(kind));
    }
  }
  out.push('\\end{circuitikz}','\\end{document}','');
  return out.join('\n');
}
export const exportCircuitTikz=circuitTikz;
