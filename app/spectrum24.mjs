// Galvani 2.4 · linear periodic analysis and uniformly sampled voltage spectra.
// The analyzer is a virtual excitation/measurement of the current patch. It never
// changes a saved source or pretends that linear RLC elements generate distortion.
import {evaluateBench} from './engine.mjs';
import {runStepTransient} from './transient23.mjs';

const fail = message => { throw new Error(message); };
const channels = ['A','B'];
const read = r=>r?.status==='ok' && Number.isFinite(r.value) ? r.value : null;
const stimuli = new Set(['sine','square','triangle']);
const physicalModes = new Set(['dc-source','ac-source','resistor','inductor','capacitor','switch','voltmeter','ammeter','wattmeter','scope','ground','load-bank','relay-coil','transformer']);

export function analyzeHarmonics(board,{stimulus='square',orders=15,scopeId}={}) {
  if(!board?.power || board.mode!=='ac') fail('Set the bench to AC and switch on bench power.');
  if(!stimuli.has(stimulus)) fail('Choose a sine, square or triangle test signal.');
  if(!Number.isInteger(orders) || orders<3 || orders>51) fail('Choose 3 to 51 harmonic orders.');
  if(board.components.some(p=>!physicalModes.has(p.type))) fail('Use a single-phase linear bench. The motor model is not supported by this analyzer.');
  const sources=board.components.filter(p=>p.type==='ac-source');
  if(sources.length!==1) fail('Patch exactly one AC source to a linear network to run the harmonic test.');
  const scopes=board.components.filter(p=>p.type==='scope');
  const scope=scopeId?scopes.find(p=>p.id===scopeId):scopes[0];
  if(!scope) fail('Place a scope and patch a differential input pair. Try the RC low-pass filter exercise.');
  const f0Hz=board.frequency;
  if(!Number.isFinite(f0Hz)||f0Hz<1e-6||f0Hz*orders>1e9) fail('The selected harmonic frequencies must be inside the solver range (1 µHz to 1 GHz).');
  const first=evaluateBench(board);if(first.status==='error')fail(first.message);
  const patched=Object.fromEntries(channels.map(c=>[c,read(first?.readings?.[scope.id]?.channels[c])!==null]));
  if(!patched.A&&!patched.B) fail('Patch both leads of scope A or B to the energized circuit, including its return.');
  const source=sources[0],fundamental=source.params?.rms??5;
  if(!(fundamental>0)) fail('Set a positive source RMS voltage before measuring its harmonics.');
  const rows=Array.from({length:orders},(_,k)=>{
    const order=1+k, frequencyHz=f0Hz*order;
    const ratio=order===1?1:stimulus==='sine'||order%2===0?0:stimulus==='square'?1/order:1/(order*order);
    const values={A:null,B:null};
    if(!ratio)for(const c of channels)values[c]=patched[c]?0:null;
    else{
      // Input phases of different orders cannot affect order-by-order magnitudes in
      // an LTI one-source network; this instrument does not reconstruct their sum.
      const r=order===1?first:evaluateBench({...board,frequency:frequencyHz,components:board.components.map(p=>p===source?{...p,params:{...p.params,rms:fundamental*ratio}}:p)});
      if(r.status==='error') fail('Order '+order+': '+r.message);
      for(const c of channels){
        values[c]=read(r.readings?.[scope.id]?.channels[c]);
        if(patched[c]&&values[c]===null) fail('Could not solve channel '+c+' at harmonic '+order+'.');
      }
    }
    return {order,frequencyHz,sourceRms:fundamental*ratio,...values};
  });
  const metrics=Object.fromEntries(channels.map(c=>{
    if(!patched[c])return [c,null];
    const fundamentalRms=rows[0][c],rest=Math.hypot(...rows.slice(1).map(r=>r[c]));
    const rms=Math.hypot(fundamentalRms,rest);
    return [c,{fundamentalRms,rms,thd:fundamentalRms>0?(rest/fundamentalRms)*100:null,thdTotal:rms>0?(rest/rms)*100:null}];
  }));
  return {kind:'harmonic',scopeId:scope.id,sourceId:source.id,stimulus,f0Hz,orders,rows,metrics};
}

function fft(re,im){
  const n=re.length;
  for(let i=1,j=0;i<n;i++){
    let b=n>>1;for(;j&b;b>>=1)j^=b;j^=b;
    if(i<j){[re[i],re[j]]=[re[j],re[i]];[im[i],im[j]]=[im[j],im[i]];}
  }
  for(let size=2;size<=n;size*=2){
    const half=size>>1;
    for(let j=0;j<half;j++){
      const a=-2*Math.PI*j/size,c=Math.cos(a),s=Math.sin(a);
      for(let i=j;i<n;i+=size){
        const k=i+half,tr=c*re[k]-s*im[k],ti=c*im[k]+s*re[k];
        re[k]=re[i]-tr;im[k]=im[i]-ti;
        re[i]+=tr;im[i]+=ti;
      }
    }
  }
}
// One-sided, coherent-gain corrected. DC is removed before windowing and
// reported separately as the unweighted sample mean. Peak values (not PSD).
export function sampledSpectrum(times,values,{window='hann'}={}){
  const n=times?.length;
  if(!Number.isInteger(n)||n<16||n>8192||(n&(n-1))!==0||values?.length!==n) fail('Use 16–8192 samples with a power-of-two record length.');
  if(window!=='hann'&&window!=='rectangular')fail('Unknown FFT window.');
  const dt=(times[n-1]-times[0])/(n-1);
  if(!Number.isFinite(dt)||dt<=0)fail('Sample times must increase at a fixed interval.');
  const origin=values[0]; let centeredMean=0,maxAC=0;
  for(let i=0;i<n;i++){
    if(!Number.isFinite(times[i]) || (i&&((times[i]<=times[i-1])||Math.abs((times[i]-times[i-1])-dt)>dt*1e-6)))fail('Sample times must increase at a fixed interval.');
    if(!Number.isFinite(values[i]))fail('This channel has an unmeasured sample.');
    centeredMean+=(values[i]-origin)/n;
  }
  const mean=origin+centeredMean,re=new Float64Array(n),im=new Float64Array(n);let sumW=0,sumW2=0;
  for(let i=0;i<n;i++){
    const w=window==='hann'?0.5-0.5*Math.cos(2*Math.PI*i/n):1;
    const centered=(values[i]-origin)-centeredMean; maxAC=Math.max(maxAC,Math.abs(centered));
    re[i]=centered*w;sumW+=w;sumW2+=w*w;
  }
  fft(re,im);
  const fs=1/dt,binHz=fs/n;
  const rows=Array.from({length:n/2},(_,i)=>{
    const bin=i+1;
    const amplitude=Math.hypot(re[bin],im[bin])*(bin===n/2?1:2)/sumW;
    return {bin,frequencyHz:bin*binHz,peakV:amplitude<=maxAC*Number.EPSILON*32?0:amplitude};
  });
  const peak=rows.reduce((a,b)=>b.peakV>a.peakV?b:a);
  return {kind:'sampled',window,n,sampleRateHz:fs,binHz,enbwHz:fs*sumW2/(sumW*sumW),nyquistHz:fs/2,mean,peak:peak.peakV>0?peak:null,rows};
}

export function stepSpectra(board,{durationMs=5,window='hann'}={}){
  if(!Number.isFinite(durationMs)||durationMs<.0001||durationMs>60000)fail('Choose a capture length from 0.0001 to 60,000 ms.');
  const capture=runStepTransient(board,{durationS:durationMs/1000,sampleCount:512});
  const times=capture.samples.map(s=>s.timeS);
  const data=Object.fromEntries(channels.map(c=>[c,capture.channels[c.toLowerCase()]?sampledSpectrum(times,capture.samples.map(s=>s[c.toLowerCase()+'V']),{window}):null]));
  return {kind:'step',window,durationMs,scopeId:capture.scopeId,data};
}

export function spectrumCsv(result,channel='A'){
  if(result.kind==='harmonic'){
    return [['order','frequency_Hz','source_V_RMS','scope_A_V_RMS','scope_B_V_RMS','stimulus','highest_order'],...result.rows.map(r=>[r.order,r.frequencyHz,r.sourceRms,r.A,r.B,result.stimulus,result.orders])].map(r=>r.join(',')).join('\r\n')+'\r\n';
  }
  const data=result.data[channel]; if(!data) fail('Choose a patched channel.');
  return [['bin','frequency_Hz','AC_component_V_peak','channel','window','record_mean_V','sample_rate_Hz','bin_spacing_Hz','window_ENBW_Hz'],...data.rows.map(r=>[r.bin,r.frequencyHz,r.peakV,channel,data.window,data.mean,data.sampleRateHz,data.binHz,data.enbwHz])].map(r=>r.join(',')).join('\r\n')+'\r\n';
}
