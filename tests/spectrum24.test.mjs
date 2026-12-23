import {test} from 'node:test';
import assert from 'node:assert/strict';
import {FIXTURES} from '../app/fixtures.mjs';
import {STEP_BOARDS} from '../app/step23-fixtures.mjs';
import {analyzeHarmonics,sampledSpectrum,stepSpectra,spectrumCsv} from '../app/spectrum24.mjs';
const rc=()=>({...FIXTURES.find(x=>x.id==='rc').make(),power:true});
const peakBin=(a,k)=>a.rows[k-1].peakV;
const near=(v,expected,eps=1e-10)=>assert.ok(Math.abs(v-expected)<=eps*Math.max(1,Math.abs(expected)),v+' expected '+expected);
function signal(fn,n=512,fs=512){const t=Array.from({length:n},(_,i)=>i/fs);return [t,t.map(fn)];}
function expected(h,shape,output){const input=5*(h%2===0?0:shape==='square'?1/h:shape==='triangle'?1/(h*h):Number(h===1));return input/(output?Math.hypot(1,h):1);}
test('RC low pass solves both scope RMS channels at each of 15 orders using analytic |H(jnω)|',()=>{
 const r=analyzeHarmonics(rc());
 for(const row of r.rows){near(row.A,expected(row.order,'square',false));near(row.B,expected(row.order,'square',true));}
 near(r.metrics.A.thd,44.9990022563);near(r.metrics.B.thd,16.3282007459);near(r.rows[2].B,Math.sqrt(10)/6);
});
test('Triangle and sine preserve fundamental; no distortion invented for sinusoid',()=>{
 const a=analyzeHarmonics(rc(),{stimulus:'triangle',orders:51}),b=analyzeHarmonics(rc(),{stimulus:'sine'});
 for(const r of a.rows)near(r.B,expected(r.order,'triangle',true));
 near(a.metrics.B.rms,Math.hypot(...a.rows.map(r=>expected(r.order,'triangle',true))));
 assert.equal(b.metrics.B.thd,0);near(b.metrics.B.rms,5/Math.SQRT2);
});
test('A patch edit changes the measured output; analysis leaves the board byte-for-byte unchanged',()=>{
 const b=rc();b.components.find(p=>p.type==='capacitor').params.capacitance*=2;const before=JSON.stringify(b),r=analyzeHarmonics(b);
 near(r.metrics.B.fundamentalRms,5/Math.sqrt(5));assert.equal(before,JSON.stringify(b));
});
test('Partial scope remains unknown rather than zero; unpatched and power-off and multiple-source boards rejected',()=>{
 const b=rc();b.wires=b.wires.filter(w=>w.from.pin!=='b+'&&w.to.pin!=='b+');
 const r=analyzeHarmonics(b);assert.equal(r.metrics.B,null);assert.ok(r.rows.every(x=>x.B===null));near(r.metrics.A.fundamentalRms,5);
 assert.throws(()=>analyzeHarmonics({...b,power:false}),/power/);
 assert.throws(()=>analyzeHarmonics({...b,wires:[]}),/Patch/);
 assert.throws(()=>analyzeHarmonics({...b,components:[...b.components,{...b.components[0],id:'VTEST'}]}),/exactly one AC/);
});
test('Zero differential voltage has undefined THD, not 0% or NaN',()=>{
 const b=rc();b.wires.find(w=>w.to.pin==='b+').from={id:'GND1',pin:'g'};const r=analyzeHarmonics(b);
 assert.equal(r.metrics.B.fundamentalRms,0);assert.equal(r.metrics.B.thd,null);assert.equal(r.rows[2].B,0);
});
test('Invalid options/range/scope and shorted source return actionable errors',()=>{
 assert.throws(()=>analyzeHarmonics(rc(),{orders:128}),/orders/);assert.throws(()=>analyzeHarmonics(rc(),{stimulus:'saw'}),/sine/);
 assert.throws(()=>analyzeHarmonics(rc(),{scopeId:'missing'}),/scope/);assert.throws(()=>analyzeHarmonics({...rc(),frequency:1e9}),/range/);
 const b=rc();b.wires.push({id:'SHORT',from:{id:'AC1',pin:'p'},to:{id:'AC1',pin:'n'}});assert.throws(()=>analyzeHarmonics(b),/short/);
});
test('Calibrated one-sided FFT RMS/peak conventions and DC independence for rectangular and Hann',()=>{
 for(const window of ['hann','rectangular']){
  const [t,v]=signal(x=>3.2+1.5*Math.sin(2*Math.PI*37*x+.8)+.75*Math.cos(2*Math.PI*97*x));
  const a=sampledSpectrum(t,v,{window});near(peakBin(a,37),1.5);near(peakBin(a,97),.75);near(a.mean,3.2);assert.equal(a.peak.bin,37);
  near(a.binHz,1);near(a.enbwHz,window==='hann'?1.5:1);near(a.sampleRateHz,512);near(a.nyquistHz,256);
 }
});
test('Nyquist bin not doubled; DC constant not converted to spurious spectral bands',()=>{
 for(const window of ['hann','rectangular']){
  const [t,v]=signal((_,i)=>2+(i%2===0?3:-3));const r=sampledSpectrum(t,v,{window});near(peakBin(r,256),3);near(r.mean,2);
  const a=sampledSpectrum(t,Array(512).fill(.1),{window});assert.equal(a.peak,null);assert.equal(a.mean,.1);assert.ok(a.rows.every(x=>x.peakV===0));
 }
});
test('Windowed off-bin spectrum matches independent direct projection and suppresses far sidelobes',()=>{
 const [t,v]=signal(x=>2*Math.sin(2*Math.PI*37.34*x+1));const rect=sampledSpectrum(t,v,{window:'rectangular'});
 const a=sampledSpectrum(t,v,{window:'hann'});const mean=v.reduce((u,x)=>u+x,0)/v.length;
 for(const k of [3,17,36,37,38,57,91]){let re=0,im=0,sw=0;for(let i=0;i<t.length;i++){const w=.5-.5*Math.cos(2*Math.PI*i/t.length),angle=-2*Math.PI*i*k/t.length;sw+=w;re+=w*(v[i]-mean)*Math.cos(angle);im+=w*(v[i]-mean)*Math.sin(angle);}
  near(peakBin(a,k),2*Math.hypot(re,im)/sw);}
 assert.ok(peakBin(a,91)<peakBin(rect,91)*.03);assert.ok(peakBin(a,37)<2&&peakBin(a,37)>1.75);
});
test('Small but representable variation on large DC remains detectable',()=>{
 const [t,v]=signal((_,i)=>1e8+((i%2)?1e-7:-1e-7));const a=sampledSpectrum(t,v,{window:'rectangular'});assert.equal(a.peak.bin,256);assert.ok(peakBin(a,256)>5e-8);
});
test('FFT rejects missing, uneven, nonfinite or unsized samples',()=>{
 const [t,v]=signal(x=>x);assert.throws(()=>sampledSpectrum(t,v.slice(1)),/length/);
 const bad=[...t];bad[50]+=.001;assert.throws(()=>sampledSpectrum(bad,v),/fixed interval/);
 const missing=[...v];missing[257]=null;assert.throws(()=>sampledSpectrum(t,missing),/unmeasured/);
 assert.throws(()=>sampledSpectrum(t,v,{window:'bogus'}),/Unknown/);
});
test('Step capture computes an actual RC spectrum without THD; validates units and complete CSV',()=>{
 const b={...STEP_BOARDS[0].make(),power:true},before=JSON.stringify(b),s=stepSpectra(b,{durationMs:5});
 const expectedMean=Array.from({length:512},(_,i)=>10*(1-Math.exp(-5*i/511))).reduce((p,q)=>p+q,0)/512;
 near(s.data.B.mean,expectedMean,2e-4);near(s.data.B.binHz,199.609375);assert.equal(s.data.B.n,512);assert.equal(s.data.B.thd,undefined);
 const csv=spectrumCsv(s,'B').trim().split('\r\n');assert.equal(csv.length,257);assert.match(csv[0],/AC_component_V_peak/);
 const hcsv=spectrumCsv(analyzeHarmonics(rc())).trim().split('\r\n');assert.equal(hcsv.length,16);assert.match(hcsv[0],/scope_B_V_RMS/);
 assert.equal(JSON.stringify(b),before);assert.throws(()=>stepSpectra(b,{durationMs:0}),/length/);
});
test('Forty-order measurement distinguishes both THD denominator conventions',()=>{
 const r=analyzeHarmonics(rc(),{orders:40}),a=r.metrics.A;
 const harmonics=Math.hypot(...Array.from({length:39},(_,n)=>expected(n+2,'square',false)));
 near(a.thd,100*harmonics/5);near(a.thdTotal,100*harmonics/Math.hypot(5,harmonics));assert.ok(a.thdTotal<a.thd);assert.equal(r.rows.at(-1).order,40);
});
test('A tiny valid driving amplitude keeps the same dimensionless distortion; zero source is rejected',()=>{
 const b=rc();b.components[0].params.rms=1e-8;const a=analyzeHarmonics(b).metrics.A;
 assert.ok(Math.abs(a.fundamentalRms-1e-8)<1e-18);near(a.thd,44.9990022563);b.components[0].params.rms=0;assert.throws(()=>analyzeHarmonics(b),/positive/);
});

test('FFT of lightly damped RLC uses accurate 512 independent output samples',()=>{
 const board={...STEP_BOARDS[2].make(),power:true};
 board.components.find(x=>x.id==='R1').params.resistance=2;
 const s=stepSpectra(board,{durationMs:6,window:'hann'}).data.B;
 const omega=Math.sqrt(1/(.01*1e-6)-100**2),n=512;
 const expected=Array.from({length:n},(_,i)=>{
   const t=.006*i/(n-1);
   return 10*(1-Math.exp(-100*t)*(Math.cos(omega*t)+100/omega*Math.sin(omega*t)));
 });
 const mean=expected.reduce((a,b)=>a+b)/n;
 assert.equal(s.n,n);
 for(const k of [8,9,10,11,12]){
   let real=0,imag=0,weight=0;
   for(let i=0;i<n;i++){
     const a=2*Math.PI*k*i/n,w=.5-.5*Math.cos(2*Math.PI*i/n),x=w*(expected[i]-mean);
     real+=x*Math.cos(a);imag-=x*Math.sin(a);weight+=w;
   }
   near(s.rows[k-1].peakV,2*Math.hypot(real,imag)/weight,.001);
 }
});
