import {MOTOR_RUN_DEFAULT} from './motor22-settings.mjs';

export function isDedicatedMotorBench(state){
  const parts=state.components;
  return parts.length===2&&parts.some(p=>p.type==='three-phase-source')&&parts.some(p=>p.type==='induction-motor');
}

// The legacy two-module trainer keeps its independent dynamometer controls.
// The ordinary rack supply uses the board frequency and its own setpoints.
export function threePhaseControl(state, part){
  const dedicated=isDedicatedMotorBench(state);
  if(dedicated){
    const run=state.motorRun??MOTOR_RUN_DEFAULT;
    return {dedicated:true,voltage:run.lineV,frequency:run.frequency,reverseSequence:false};
  }
  return {dedicated:false,voltage:part.params?.voltage??400,frequency:state.frequency,
    reverseSequence:part.params?.reverseSequence??false};
}

const equipment=(id,type,x,y)=>({id,type,x,y,params:{},rotation:0});
export function makeMotorBoard(wired=true){
  return {name:wired?'Three-phase induction motor':'Wire a three-phase motor',power:false,mode:'ac',frequency:50,components:[
    equipment('PS1','three-phase-source',320,330),equipment('M1','induction-motor',750,330)
  ],wires:wired?['a','b','c'].map((pin,i)=>({id:'W'+(i+1),from:{id:'PS1',pin},to:{id:'M1',pin}})):[]};
}
export function readMotorBoard(s,{allowOff=false}={}){
  const no=reason=>({ready:false,reason});
  const sources=s.components.filter(x=>x.type==='three-phase-source'), motors=s.components.filter(x=>x.type==='induction-motor');
  if(sources.length!==1||motors.length!==1||s.components.length!==2)
    return no('Load the motor bench, or use only a three-phase supply and an induction motor.');
  const src=sources[0].id,motor=motors[0].id, seen=new Set();
  for(const w of s.wires){
    const a=w.from.id===src?w.from:w.to,b=a===w.from?w.to:w.from;
    if(a.id!==src||b.id!==motor||a.pin!==b.pin||!['a','b','c'].includes(a.pin)||seen.has(a.pin))
      return no('Correct crossed or duplicate leads. Connect source A to motor A, B to B and C to C.');
    seen.add(a.pin);
  }
  if(seen.size!==3)return no('Connect the missing phase leads: A to A, B to B and C to C.');
  if(s.mode!=='ac')return no('Set the board to AC.');
  if(!s.power&&!allowOff)return no('Turn on Bench power to calculate motor readings.');
  return {ready:true};
}
