// The dedicated motor experiment owns these settings (not the AC rack's generic
// frequency). They contain no live power state and are safe to restore offline.
export const MOTOR_START=Object.freeze({lineV:400,frequency:50,poles:4,connection:'wye'});
export const MOTOR_RUN_DEFAULT=Object.freeze({version:1,...MOTOR_START,mode:'load',loadNm:8,slipPercent:4});

export function parseMotorRun(o){
  const inRange=(v,min,max)=>Number.isFinite(v)&&v>=min&&v<=max;
  if(!o || typeof o!=='object' || Array.isArray(o) || o.version!==1 ||
    !inRange(o.lineV,0,600) || !inRange(o.frequency,20,100) ||
    ![2,4,6,8].includes(o.poles) || !['wye','delta'].includes(o.connection) ||
    !['load','slip'].includes(o.mode) || !inRange(o.loadNm,0,5000) ||
    !inRange(o.slipPercent,0,100)) throw new Error('Invalid motor experiment settings.');
  return {version:1,lineV:o.lineV,frequency:o.frequency,poles:o.poles,connection:o.connection,
    mode:o.mode,loadNm:o.loadNm,slipPercent:o.slipPercent};
}
