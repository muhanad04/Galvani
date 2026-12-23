// Values as people write them on a schematic: 4.7k, 4k7, 220n, 10 mH, 1e3.
const PREFIX={T:1e12,G:1e9,M:1e6,k:1e3,K:1e3,'':1,m:1e-3,u:1e-6,'µ':1e-6,'μ':1e-6,n:1e-9,p:1e-12};
const UNIT={Ω:'Ω','Ω':'Ω',ohm:'Ω',ohms:'Ω',R:'Ω',F:'F',H:'H',V:'V',A:'A',Hz:'Hz',W:'W'};
const PLAIN=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
const WRITTEN=/^([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)\s*([TGMkKmuµμnp]?)\s*(Ω|Ω|ohms?|R|F|Hz|H|V|A|W)?$/;
const INFIX=/^([+-]?\d+)([TGMkKmuµμnpR])(\d+)$/;
/**
 * Read text typed into a field whose shown unit is `unit` (such as 'µF') and
 * whose SI value is shown × scale. Returns the number in the field's own unit,
 * or null. A bare number is already in that unit; a prefix or unit overrides it.
 */
export function readQuantity(text,{unit='',scale=1}={}){
  const s=text.trim().replace(/−/g,'-');
  if(PLAIN.test(s))return Number(s);
  const base=unit.replace(/^[TGMkmµnp](?=.)/,'');
  if(!Object.values(UNIT).includes(base))return null;
  let m=INFIX.exec(s);
  if(m)return m[2]==='R'&&base!=='Ω'?null:tidy(Number(m[1]+'.'+m[3])*(m[2]==='R'?1:PREFIX[m[2]]),scale);
  m=WRITTEN.exec(s);
  if(!m||(!m[2]&&!m[3]))return null;
  if(m[3]&&UNIT[m[3]]!==base)return null;
  return tidy(Number(m[1])*PREFIX[m[2]],scale);
}
const tidy=(si,scale)=>{const x=Number((si/scale).toPrecision(12));return Number.isFinite(x)?x:null;};
