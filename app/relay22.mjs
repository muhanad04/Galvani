/**
 * Ideal low-side relay coil: a series R–L energized by a DC supply, then
 * disconnected at t=0. An antiparallel constant-drop clamp returns coil
 * current until it reaches zero. Winding voltage is measured positive
 * at the supply-side terminal. Positive clampV is the magnitude of its
 * negative terminal voltage during flyback.
 *
 * Coil mechanics are not simulated. The contact flag is a logical current
 * threshold, not a measured pick-up/drop-out timing or part-rating claim.
 * No saturation, bounce, wiring parasitics, or frequency-dependent losses.
 */
export const RELAY_DEFAULTS = Object.freeze({
  supplyV:24, resistanceOhm:240, inductanceH:.24, clampV:.7,
  releaseCurrentA:.02, sampleCount:361,
});
const LIMIT = Object.freeze({
  supplyV:[0,1e6], resistanceOhm:[1e-9,1e12], inductanceH:[1e-12,1e4],
  clampV:[0,1e6], releaseCurrentA:[0,1e15], sampleCount:[2,5000],
  timeS:[0,1e16],
});
function finite(value,key,[min,max]){
  if(typeof value!=='number'||!Number.isFinite(value)||value<min||value>max) {
    throw new RangeError(key+' must be a finite number from '+min+' to '+max+'.');
  }
  return value===0?0:value;
}
export function solveRelayRelease(options={}){
  if(!options||typeof options!=='object'||Array.isArray(options)) throw new RangeError('Provide relay settings as an object.');
  const values=Object.fromEntries(Object.entries(RELAY_DEFAULTS).map(([key,value])=>[key,options[key]===undefined?value:options[key]]));
  const supplyV=finite(values.supplyV,'Supply voltage (V)',LIMIT.supplyV);
  const resistanceOhm=finite(values.resistanceOhm,'Coil resistance (Ω)',LIMIT.resistanceOhm);
  const inductanceH=finite(values.inductanceH,'Coil inductance (H)',LIMIT.inductanceH);
  const clampV=finite(values.clampV,'Clamp drop (V)',LIMIT.clampV);
  const releaseCurrentA=finite(values.releaseCurrentA,'Contact threshold (A)',LIMIT.releaseCurrentA);
  const sampleCount=finite(values.sampleCount,'Sample count',LIMIT.sampleCount);
  if(!Number.isInteger(sampleCount)) throw new RangeError('Sample count must be an integer.');
  const steadyCurrentA=supplyV/resistanceOhm;
  // Starting current may be lower for a partially energized coil. It cannot
  // exceed steady state in this coil, driven only by the configured supply.
  const initialCurrentA=finite(options.initialCurrentA??steadyCurrentA,'Initial current (A)',[0,steadyCurrentA]);
  const timeConstantS=inductanceH/resistanceOhm, clampEquivalentA=clampV/resistanceOhm;
  function timeAt(target){
    if(initialCurrentA<=target) return 0;
    const floorV=resistanceOhm*target+clampV;
    if(floorV===0) return null; // Ideal zero-drop freewheel approaches, but never reaches, 0 A.
    const remainingV=resistanceOhm*(initialCurrentA-target);
    const ratio=remainingV/floorV;
    const log=Number.isFinite(ratio)?Math.log1p(ratio):Math.log(remainingV)-Math.log(floorV);
    return timeConstantS*log;
  }
  const releaseTimeS=timeAt(releaseCurrentA), zeroTimeS=timeAt(0);
  const pretriggerS=finite(options.pretriggerS??.35*timeConstantS,'Pretrigger duration (s)',LIMIT.timeS);
  const durationS=finite(options.durationS??Math.max(5*timeConstantS,1.12*(releaseTimeS??0),1.12*(zeroTimeS??0)),'Capture duration after opening (s)',LIMIT.timeS);
  if(durationS<=0) throw new RangeError('Capture duration after opening must be positive.');
  const initialStoredEnergyJ=.5*inductanceH*initialCurrentA**2;

  // E_clamp = clampV∫i(t)dt. Computing the ratio to E_initial avoids
  // cancellation as Ri0/clampV tends to zero (nearly rectangular voltage).
  let clampFraction=0, coilFraction=1;
  if(clampV>0&&initialCurrentA>0){
    const x=resistanceOhm*initialCurrentA/clampV;
    if(x<1e-3){
      coilFraction=x*(2/3+x*(-1/2+x*(2/5-x/3)));
      clampFraction=1-coilFraction;
    } else if(Number.isFinite(x)){
      clampFraction=Math.max(0,Math.min(1,(2/x)*(1-Math.log1p(x)/x)));
      coilFraction=1-clampFraction;
    }
  }
  const clampEnergyJ=initialStoredEnergyJ*clampFraction;
  const coilEnergyJ=initialStoredEnergyJ*coilFraction;
  const peakCoilVoltageV=initialCurrentA>0?clampV:0;
  const peakSwitchVoltageV=supplyV+peakCoilVoltageV;

  // With a partial initial charge, extrapolate the configured DC energizing
  // step only as far back as zero current. A full equilibrium has no finite
  // startup marker. No negative pretrigger current is invented.
  const startS=initialCurrentA>=steadyCurrentA?-Infinity:timeConstantS*Math.log1p(-initialCurrentA/steadyCurrentA);
  const range=pretriggerS+durationS, gridStep=range/(sampleCount-1);
  const times=new Set([0,durationS]);
  for(let i=0;i<sampleCount;i++){
    times.add(i===0?(pretriggerS===0?0:-pretriggerS):i===sampleCount-1?durationS:(i/(sampleCount-1))*range-pretriggerS);
  }
  const put=t=>{ if(Number.isFinite(t)&&t>=-pretriggerS&&t<=durationS) times.add(t); };
  put(releaseTimeS);put(zeroTimeS);put(startS);
  if(pretriggerS>0) put(-Math.min(gridStep/1024,pretriggerS/2,timeConstantS/1024));
  if(zeroTimeS>0) put(zeroTimeS-Math.min(gridStep/1024,zeroTimeS/4,timeConstantS/1024));
  const samples=[...times].sort((a,b)=>a-b).map(timeS=>{
    if(timeS<0){
      const supplied=timeS>=startS;
      const currentA=supplied?(startS===-Infinity?initialCurrentA:-steadyCurrentA*Math.expm1((startS-timeS)/timeConstantS)):0;
      return {timeS,currentA,coilVoltageV:supplied?supplyV:0,switchVoltageV:supplied?0:supplyV,
        clampCurrentA:0,contactClosed:currentA>releaseCurrentA,phase:supplied?'energized':'idle'};
    }
    const conducting=initialCurrentA>0&&(zeroTimeS===null||timeS<zeroTimeS);
    if(!conducting){
      return {timeS,currentA:0,coilVoltageV:0,switchVoltageV:supplyV,clampCurrentA:0,contactClosed:false,phase:'idle'};
    }
    const k=timeS/timeConstantS, toZero=zeroTimeS===null?Infinity:(zeroTimeS-timeS)/timeConstantS;
    const currentA=timeS===0?initialCurrentA:timeS===releaseTimeS?releaseCurrentA:
      toZero<.25?clampEquivalentA*Math.expm1(toZero):
      Math.max(0,initialCurrentA*Math.exp(-k)+clampEquivalentA*Math.expm1(-k));
    return {timeS,currentA,coilVoltageV:-clampV||0,switchVoltageV:peakSwitchVoltageV,
      clampCurrentA:currentA,contactClosed:releaseTimeS===null||timeS<releaseTimeS,phase:'clamped'};
  });
  return {supplyV,resistanceOhm,inductanceH,clampV,releaseCurrentA,sampleCount,pretriggerS,durationS,
    steadyCurrentA,initialCurrentA,timeConstantS,releaseTimeS,zeroTimeS,initialStoredEnergyJ,
    clampEnergyJ,coilEnergyJ,peakCoilVoltageV,peakSwitchVoltageV,samples};
}
