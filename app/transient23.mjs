// Adaptive, L-stable two-stage SDIRK MNA for one ideal DC supply stepping from 0 V.
// All C voltages and L currents start at zero. The first point is t=0−.
import {CATALOG} from './catalog.mjs';

const allowed=new Set(['dc-source','resistor','capacitor','inductor','switch','ground','scope']);
const passives={resistor:['R','resistance'],capacitor:['C','capacitance'],inductor:['L','inductance']};
export const STEP_LIMITS=Object.freeze({maxParts:64,maxNodes:60,maxWires:160,minDurationS:1e-7,maxDurationS:60,minSamples:41,maxSamples:1001,maxSubdivision:16});
const fail=m=>{throw Error(m)};
const GAMMA=1-1/Math.sqrt(2), COUPLING=(1-GAMMA)/GAMMA;
const RTOL=1e-6, MAX_WORK=65_000_000, MAX_TRIALS=100_000;
const unresolved=()=>fail('The solver could not resolve this time window within its accuracy budget. Try a shorter window or less extreme component values.');
const endpoint=(id,pin)=>id+'.'+pin;
function forest(){
 const p=new Map();
 return {root:function root(n){if(!p.has(n))p.set(n,n);const k=p.get(n);if(k===n)return n;const r=root(k);p.set(n,r);return r;},join(a,b){p.set(this.root(a),this.root(b));}};
}
function finite(value,min,max,name){
 if(!Number.isFinite(value)||value<min||value>max)fail(name+' is outside this experiment’s supported range.');
 return value;
}
function parameters(c,key){return c.params?.[key]??CATALOG[c.type].defaults[key];}
function prepare(board){
 if(board?.mode!=='dc')fail('Select DC on the patchboard before capturing a supply step.');
 if(board?.power!==true)fail('Switch on Bench power to enable a simulated capture.');
 const {components,wires}=board;
 if(!Array.isArray(components)||components.length>STEP_LIMITS.maxParts||!Array.isArray(wires)||wires.length>STEP_LIMITS.maxWires)fail('This experiment supports up to 64 modules and 160 leads.');
 const parts=new Map(),pins=new Set(),patched=new Set(),ground=[],metal=forest();
 for(const c of components){
   if(!c||typeof c.id!=='string'||!/^[A-Za-z][A-Za-z0-9_-]{0,23}$/.test(c.id)||parts.has(c.id))fail('Every module must have a unique ID.');
   if(!allowed.has(c.type))fail('Supply step does not model '+(CATALOG[c.type]?.label??'that equipment')+'. Keep only DC supply, R, L, C, switches, ground, and one scope.');
   parts.set(c.id,c);
   for(const p of CATALOG[c.type].pins)pins.add(endpoint(c.id,p.id));
   if(c.type==='ground')ground.push(endpoint(c.id,'g'));
   if(c.type==='switch'){
     const closed=parameters(c,'closed');
     if(typeof closed!=='boolean')fail('Set '+c.id+' to either closed or open.');
     if(closed)metal.join(endpoint(c.id,'a'),endpoint(c.id,'b'));
   }
 }
 for(const g of ground.slice(1))metal.join(ground[0],g);
 for(const lead of wires){
   const a=endpoint(lead?.from?.id,lead?.from?.pin),b=endpoint(lead?.to?.id,lead?.to?.pin);
   if(!pins.has(a)||!pins.has(b)) fail('A lead ends at an invalid socket.');
   if(a===b)continue;
   metal.join(a,b);patched.add(a);patched.add(b);
 }
 const all=type=>components.filter(x=>x.type===type);
 const source=all('dc-source'),scopes=all('scope');
 if(source.length!==1)fail('Use exactly one DC supply.');
 if(scopes.length!==1)fail('Use exactly one oscilloscope.');
 const net=(c,k)=>metal.root(endpoint(c.id,k)),V=source[0],scope=scopes[0];
 const p=net(V,'p'),n=net(V,'n');
 if(p===n)fail('The DC supply is shorted by a wire or closed switch.');
 const reachable=forest(),capOnly=forest(), branches=[];
 reachable.join(p,n);
 for(const c of components){
   if(!Object.hasOwn(passives,c.type))continue;
   const [kind,key]=passives[c.type],a=net(c,'a'),b=net(c,'b');
   const value=finite(parameters(c,key),1e-12,1e15,c.id+' '+key);
   if(a===b)continue;
   reachable.join(a,b);if(kind==='C')capOnly.join(a,b);
   branches.push({a,b,kind,value});
 }
 if(capOnly.root(p)===capOnly.root(n))fail('An ideal voltage step directly across a capacitor requires an impulse. Put a resistor in series with the capacitive path.');
 const nearSource=a=>reachable.root(a)===reachable.root(n);
 const makeChannel=k=>{
   const ap=endpoint(scope.id,k+'+'),bp=endpoint(scope.id,k+'-'),a=metal.root(ap),b=metal.root(bp);
   return patched.has(ap)&&patched.has(bp)&&(a===b||nearSource(a)&&nearSource(b))?[a,b]:null;
 };
 const probes={a:makeChannel('a'),b:makeChannel('b')};
 if(!probes.a&&!probes.b)fail('Patch both legs of at least one scope channel into the supply’s circuit. Separate floating islands have no measurement reference.');
 const active=branches.filter(x=>nearSource(x.a)),nodes=new Set([n,p,...active.flatMap(x=>[x.a,x.b])]);
 if(nodes.size>STEP_LIMITS.maxNodes)fail('This experiment supports up to 60 connected electrical nodes.');
 return {p,n,active,nodes,probes,scopeId:scope.id,sourceId:V.id,voltage:finite(parameters(V,'voltage'),-1e6,1e6,'Supply voltage')};
}
// Scaled partial-pivot LU reused for trials of the same size. Normalize rows first
// because voltage constraints and conductance equations have different units.
function factor(a){
 const m=a.length,scales=new Float64Array(m),swaps=new Int32Array(m);
 for(let i=0;i<m;i++){
   const scale=Math.max(...a[i].map(Math.abs));
   if(!Number.isFinite(scale)||scale===0)fail('The transient circuit has an undefined node. Check for missing return paths.');
   scales[i]=scale;for(let j=0;j<m;j++)a[i][j]/=scale;
 }
 for(let j=0;j<m;j++){
   let k=j;for(let i=j+1;i<m;i++)if(Math.abs(a[i][j])>Math.abs(a[k][j]))k=i;
   if(Math.abs(a[k][j])<1e-13)fail('The transient circuit is singular or too ill-conditioned at this time step. Check extreme component values and wiring.');
   swaps[j]=k;if(k!==j)[a[j],a[k]]=[a[k],a[j]];
   for(let i=j+1;i<m;i++){
     a[i][j]/=a[j][j];
     for(let h=j+1;h<m;h++)a[i][h]-=a[i][j]*a[j][h];
   }
 }
 return b=>{
   for(let i=0;i<m;i++)b[i]/=scales[i];
   for(let i=0;i<m;i++){const k=swaps[i];if(k!==i)[b[i],b[k]]=[b[k],b[i]];}
   for(let i=1;i<m;i++)for(let j=0;j<i;j++)b[i]-=a[i][j]*b[j];
   for(let i=m-1;i>=0;i--){
     for(let j=i+1;j<m;j++)b[i]-=a[i][j]*b[j];
     b[i]/=a[i][i];if(!Number.isFinite(b[i]))fail('The transient solver overflowed; try less extreme values or a different time window.');
   }
   return b;
 };
}
// Start conservatively from the smallest active RC, L/R or LC time scale.
// This prevents the two trial solutions from both stepping past a fast edge
// and accidentally agreeing once it has already been numerically damped out.
function startupLimit(parts){
 let rMin=Infinity,rMax=0,cMin=Infinity,lMin=Infinity;
 for(const {kind,value} of parts){
   if(kind==='R'){rMin=Math.min(rMin,value);rMax=Math.max(rMax,value);}
   else if(kind==='C')cMin=Math.min(cMin,value);
   else lMin=Math.min(lMin,value);
 }
 return Math.min(rMin*cMin,rMax?lMin/rMax:Infinity,Math.sqrt(lMin*cMin))/16;
}

export function runStepTransient(board,{durationS=.02,sampleCount=401,stepsPerSample}={}){
 const l=STEP_LIMITS;
 finite(durationS,l.minDurationS,l.maxDurationS,'Time window');
 if(!Number.isInteger(sampleCount)||sampleCount<l.minSamples||sampleCount>l.maxSamples)fail('Choose 41–1001 displayed samples.');
 // Legacy fixed substep option is accepted for existing callers. The adaptive
 // algorithm determines every accepted integration step irrespective of it.
 if(stepsPerSample!==undefined&&(!Number.isInteger(stepsPerSample)||stepsPerSample<1||stepsPerSample>l.maxSubdivision))fail('Choose 1–16 integration steps per displayed sample.');
 const t=prepare(board), ids=new Map([...t.nodes].filter(x=>x!==t.n).map((x,i)=>[x,i]));
 const i=n=>ids.has(n)?ids.get(n):-1,m=ids.size+1,last=m-1,positive=i(t.p);
 const parts=t.active.map(({a,b,kind,value})=>({a:i(a),b:i(b),kind,value}));
 const dynamic=parts.filter(x=>x.kind!=='R'), k=dynamic.length;
 const probes=Object.fromEntries(Object.entries(t.probes).map(([key,v])=>[key,v?.map(i)??null]));
 const rhs=new Float64Array(m);
 const delta=([a,b])=> (a<0?0:rhs[a])-(b<0?0:rhs[b]);
 const boardside=()=>[probes.a?delta(probes.a):null,probes.b?delta(probes.b):null];
 const base=Math.abs(t.voltage), voltsATol=Math.max(1e-12,base*1e-8);
 const fineV=[0,0], coarseV=[0,0], cache=new Map();
 const options=new Float64Array(k), stageOne=new Float64Array(k), x=new Float64Array(k);
 const coarse=new Float64Array(k), between=new Float64Array(k), fine=new Float64Array(k);
 let work=0, rejected=0, trials=0, maxAccepted=0, minAccepted=Infinity;
 // Bound both integration loops and factorization work, including adversarial
 // fixtures. Never return a partly converged trace under a CAPTURED label.
 const charge=cost=>{
   work+=cost;
   if(work>MAX_WORK)unresolved();
 };
 function equation(h){
   const key=Number(h.toPrecision(13));
   if(cache.has(key))return cache.get(key);
   charge(m*m*m);
   const mat=Array.from({length:m},()=>new Float64Array(m)),g=new Float64Array(k);
   const span=GAMMA*key;
   let j=0;
   for(const x of parts){
     const {a,b,kind,value}=x,admittance=kind==='R'?1/value:kind==='C'?value/span:span/value;
     if(kind!=='R')g[j++]=admittance;
     if(a>=0){mat[a][a]+=admittance;if(b>=0)mat[a][b]-=admittance;}
     if(b>=0){mat[b][b]+=admittance;if(a>=0)mat[b][a]-=admittance;}
   }
   mat[positive][last]=mat[last][positive]=1;
   const entry={solve:factor(mat),g};
   if(cache.size>=48)cache.delete(cache.keys().next().value);
   cache.set(key,entry);
   return entry;
 }
 function stage(eq,prior,out){
   charge(m*m+3*k+5);
   rhs.fill(0);rhs[last]=t.voltage;
   for(let j=0;j<k;j++){
     const {a,b,kind}=dynamic[j], inject=kind==='C'?eq.g[j]*prior[j]:-prior[j];
     if(a>=0)rhs[a]+=inject;if(b>=0)rhs[b]-=inject;
   }
   eq.solve(rhs);
   for(let j=0;j<k;j++){
     const {a,b,kind}=dynamic[j];
     const v=(a<0?0:rhs[a])-(b<0?0:rhs[b]);
     out[j]=kind==='C'?v:prior[j]+eq.g[j]*v;
   }
 }
 function step(h,prior,next,readings){
   const eq=equation(h);
   stage(eq,prior,stageOne);
   for(let j=0;j<k;j++)options[j]=prior[j]+COUPLING*(stageOne[j]-prior[j]);
   stage(eq,options,next);
   if(readings){
     readings[0]=probes.a?delta(probes.a):null;
     readings[1]=probes.b?delta(probes.b):null;
   }
 }
 function error(coarse,fine,start,abs){
   // The difference divides by 2²−1 for the estimated error of the pair of half steps.
   return Math.abs(coarse-fine)/(3*(abs+RTOL*Math.max(Math.abs(start),Math.abs(fine))));
 }
 const init=boardside(),samples=[{timeS:0,aV:init[0],bV:init[1]}];
 const sampleSpacingS=durationS/(sampleCount-1), start=Math.min(startupLimit(parts),durationS);
 let nextH=2**Math.floor(Math.log2(start)),time=0,readings=init;
 if(!k){step(sampleSpacingS,x,fine,fineV);readings=fineV;}
 for(let d=1;d<sampleCount;d++){
   const target=d*durationS/(sampleCount-1);
   while(k&&time<target){
     const left=target-time;
     // Clip to output timestamps, which do not set the target integration error
     // or the preferred step. A short clipped step cannot cause a big growth jump.
     const clip=left<=nextH*(1+8*Number.EPSILON),h=clip?left:nextH;
     if(time+h===time||!Number.isFinite(h)||h<=0)fail('The solver could not resolve this time window at available numerical precision. Try a shorter window or less extreme component values.');
     if(++trials>MAX_TRIALS)unresolved();
     step(h,x,coarse,coarseV);
     step(h/2,x,between);
     step(h/2,between,fine,fineV);
     let e=0;
     for(let j=0;j<k;j++)e=Math.max(e,error(coarse[j],fine[j],x[j],dynamic[j].kind==='C'?voltsATol:1e-12));
     for(let j=0;j<2;j++)if(probes[j===0?'a':'b'])e=Math.max(e,error(coarseV[j],fineV[j],readings[j],voltsATol));
     if(!Number.isFinite(e)||e>1){
       rejected++;nextH=h/2;
       continue;
     }
     x.set(fine);readings=[fineV[0],fineV[1]];
     maxAccepted=Math.max(maxAccepted,h/2);minAccepted=Math.min(minAccepted,h/2);
     time=clip?target:time+h;
     // Quantize growth after non-clipped trials to reuse the two factorizations.
     if(!clip){
       if(e<.075)nextH*=2;
       else if(e>.8)nextH*=.5;
     }
   }
   samples.push({timeS:target,aV:readings[0],bV:readings[1]});
 }
 const integration={method:'adaptive-sdirk2',relativeTolerance:RTOL,
   minStepS:maxAccepted?minAccepted:0,maxStepS:maxAccepted,accepted:trials-rejected,rejected};
 return {durationS,sampleCount,timeStepS:maxAccepted,sampleSpacingS,integration,
   voltage:t.voltage,sourceId:t.sourceId,scopeId:t.scopeId,channels:{a:!!probes.a,b:!!probes.b},samples};
}
