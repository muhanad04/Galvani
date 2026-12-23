import test from 'node:test';
import assert from 'node:assert/strict';
import {RELAY_DEFAULTS,solveRelayRelease} from '../app/relay22.mjs';

const approx=(got,want,tol=1e-11)=>{
  assert.ok(Number.isFinite(got)&&Math.abs(got-want)<=tol,`expected ${want}; got ${got}; tolerance ${tol}`);
};

test('24 V / 240 Ω / 240 mH reference: .7 V and 24 V clamp change dropout time and switch stress',()=>{
  const diode=solveRelayRelease(), higher=solveRelayRelease({clampV:24});
  assert.equal(RELAY_DEFAULTS.clampV,.7);
  for(const trace of [diode,higher]){
    approx(trace.initialCurrentA,.1);approx(trace.timeConstantS,.001);
    approx(trace.initialStoredEnergyJ,.0012);
    approx(trace.coilEnergyJ+trace.clampEnergyJ,trace.initialStoredEnergyJ);
    const opening=trace.samples.find(s=>s.timeS===0);
    assert.equal(opening.contactClosed,true);assert.equal(opening.currentA,.1);
    assert.equal(opening.coilVoltageV,-trace.clampV);
    assert.equal(opening.switchVoltageV,trace.peakSwitchVoltageV);
    const release=trace.samples.find(s=>s.timeS===trace.releaseTimeS);
    assert.equal(release.currentA,.02);assert.equal(release.contactClosed,false);
    const end=trace.samples.find(s=>s.timeS===trace.zeroTimeS);
    assert.equal(end.currentA,0);assert.equal(end.clampCurrentA,0);
    assert.equal(end.switchVoltageV,24);
  }
  approx(diode.releaseTimeS,.0015020551513955063,1e-14);
  approx(higher.releaseTimeS,.0005108256237659907,1e-14);
  approx(diode.peakSwitchVoltageV,24.7);approx(higher.peakSwitchVoltageV,48);
  assert.equal(diode.durationS,higher.durationS);
  assert.ok(diode.coilEnergyJ>higher.coilEnergyJ);
});

test('independent RK4 integration agrees with the closed-form current and energy split',()=>{
  for(const params of [
    {supplyV:12,resistanceOhm:82,inductanceH:.035,clampV:1.2,releaseCurrentA:.015},
    {supplyV:36,resistanceOhm:250,inductanceH:.1,clampV:82,releaseCurrentA:.032},
    {supplyV:18,resistanceOhm:47,inductanceH:.091,clampV:.06,releaseCurrentA:.008,initialCurrentA:.31},
  ]){
    const trace=solveRelayRelease(params);
    function integrateUntil(t){
      const N=4096,h=t/N,R=params.resistanceOhm,L=params.inductanceH,V=params.clampV;
      const k=i=>-(R*i+V)/L;
      let i=trace.initialCurrentA, q=0, e=0;
      for(let n=0;n<N;n++){
        const j=i+h*k(i)/2, l=i+h*k(j)/2, m=i+h*k(l);
        q+=h*(i+2*j+2*l+m)/6;
        e+=R*h*(i*i+2*j*j+2*l*l+m*m)/6;
        i+=h*(k(i)+2*k(j)+2*k(l)+k(m))/6;
      }
      return {i,clamp:V*q,coil:e};
    }
    approx(integrateUntil(trace.releaseTimeS).i,params.releaseCurrentA,1e-9);
    const {i,clamp,coil}=integrateUntil(trace.zeroTimeS);
    approx(i,0,1e-9);
    approx(clamp,trace.clampEnergyJ,3e-9);
    approx(coil,trace.coilEnergyJ,3e-9);
  }
});

test('ideal zero-drop clamp has a finite positive threshold time, but never reaches exactly zero',()=>{
  const a=solveRelayRelease({clampV:0});
  approx(a.releaseTimeS,.001*Math.log(5));
  assert.equal(a.zeroTimeS,null);assert.equal(a.clampEnergyJ,0);
  assert.equal(a.samples.at(-1).phase,'clamped');assert.ok(a.samples.at(-1).currentA>0);
  const b=solveRelayRelease({clampV:0,releaseCurrentA:0});
  assert.equal(b.releaseTimeS,null);assert.equal(b.samples.at(-1).contactClosed,true);
  const c=solveRelayRelease({clampV:1,releaseCurrentA:0});
  assert.equal(c.releaseTimeS,c.zeroTimeS);assert.equal(c.samples.at(-1).contactClosed,false);
});

test('partial energization starts from a physically valid zero and cannot satisfy a threshold above initial current',()=>{
  const a=solveRelayRelease({initialCurrentA:.01,pretriggerS:.001,releaseCurrentA:.02});
  assert.equal(a.samples[0].currentA,0);
  assert.equal(a.samples[0].phase,'idle');
  assert.equal(a.releaseTimeS,0);
  const open=a.samples.find(s=>s.timeS===0);
  assert.equal(open.contactClosed,false);assert.equal(open.currentA,.01);
  const before=a.samples.filter(p=>p.timeS<0).at(-1);
  assert.ok(before.currentA<=.01&&before.currentA>.0099);
  assert.equal(before.coilVoltageV,24);
  const initial=solveRelayRelease({supplyV:0});
  assert.equal(initial.peakCoilVoltageV,0);assert.equal(initial.initialStoredEnergyJ,0);
  assert.equal(initial.zeroTimeS,0);assert.equal(initial.releaseTimeS,0);
  assert.ok(initial.samples.every(s=>s.currentA===0));
});

test('high clamp-to-coil ratio retains small positive winding energy, sorted times and nonnegative current',()=>{
  const trace=solveRelayRelease({
    supplyV:1e-9,resistanceOhm:1,inductanceH:1,clampV:1e6,releaseCurrentA:2e-10,
  });
  assert.ok(trace.coilEnergyJ>0);assert.ok(trace.coilEnergyJ<trace.initialStoredEnergyJ*1e-14);
  approx(trace.zeroTimeS,1e-15,1e-28);
  for(const [i,s] of trace.samples.entries()){
    assert.ok(s.currentA>=0);
    assert.ok(Object.values(s).filter(v=>typeof v==='number').every(Number.isFinite));
    if(i) assert.ok(s.timeS>trace.samples[i-1].timeS);
  }
});

test('capture bounds do not move analytic event times',()=>{
  const a=solveRelayRelease({pretriggerS:0,durationS:.00025,sampleCount:2});
  assert.equal(a.samples[0].timeS,0);assert.equal(a.samples.at(-1).timeS,.00025);
  assert.ok(a.releaseTimeS>.00025);assert.ok(a.samples.every(s=>s.contactClosed));
  assert.ok(!a.samples.some(s=>s.timeS===a.releaseTimeS));
});

test('undefined properties from the board adapter preserve contact defaults',()=>{
  const r=solveRelayRelease({supplyV:24,resistanceOhm:240,inductanceH:.24,initialCurrentA:undefined,releaseCurrentA:undefined});
  assert.equal(r.releaseCurrentA,.02);
  approx(r.releaseTimeS,.0015020551513955063,1e-14);
});

test('invalid inputs reject rather than emitting non-finite waveform or energy',()=>{
  for(const overrides of [
    null,{resistanceOhm:0},{inductanceH:-1},{clampV:-1},{supplyV:Infinity},
    {releaseCurrentA:NaN},{sampleCount:5.5},{initialCurrentA:.5},{durationS:0},
  ]) assert.throws(()=>solveRelayRelease(overrides),RangeError);
});
