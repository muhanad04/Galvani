// The board, solver, inspector and file format share these stable type and pin IDs.
// Defaults are in SI. Numeric inspector fields are expressed in display units:
// stored SI value = displayed value × scale. Source phases are in degrees.
const polar = [{id:'p',label:'+'}, {id:'n',label:'−'}];
const phases = ['A','B','C'].map(label=>({id:label.toLowerCase(),label}));
const pair = [{id:'a',label:'A'}, {id:'b',label:'B'}];
const num=(key,label,unit,scale=1,min=undefined,max=undefined)=>({key,label,unit,type:'number',scale,min,max,step:'any'});
const mod=(label,prefix,category,w,h,pins,defaults,fields,keywords)=>({
  label,prefix,category,width:w,height:h,pins,defaults,fields,keywords
});
export const THREE_PHASE=Object.freeze({voltage:400,maximumVoltage:600,reverseSequence:false});
// Single source for the transformer's defaults and limits, in SI: the solver and
// the inspector read the same numbers. A small 240 V : 120 V training unit.
export const TRANSFORMER=Object.freeze({
  ratio:{value:2,min:0.01,max:100},
  primaryResistance:{value:4,min:0.001,max:1e6},secondaryResistance:{value:1,min:0.001,max:1e6},
  primaryLeakage:{value:0.012,min:0,max:1000},secondaryLeakage:{value:0.003,min:0,max:1000},
  magnetizingInductance:{value:3,min:1e-6,max:1e6},coreResistance:{value:4800,min:0.1,max:1e9},
});
const winding=(key,label,unit,scale=1)=>num(key,label,unit,scale,TRANSFORMER[key].min/scale,TRANSFORMER[key].max/scale);
export const CATALOG = {
  'dc-source': mod('DC supply','V','Sources',196,138,polar,{voltage:12},
    [num('voltage','Voltage','V')], 'direct current battery bench supply power source voltage vdc'),
  'ac-source': mod('AC supply','AC','Sources',196,138,polar,{rms:5,phase:0},
    [num('rms','RMS voltage','V',1,0),num('phase','Phase','°')], 'alternating current sine wave sinusoidal generator excitation rms vac'),
  'three-phase-source': mod('Three-phase supply','PS','Sources',230,157,phases,{voltage:THREE_PHASE.voltage,reverseSequence:THREE_PHASE.reverseSequence},[
    num('voltage','Line-to-line RMS voltage','V',1,0,THREE_PHASE.maximumVoltage),
    {key:'reverseSequence',label:'Reverse phase order (ACB)',type:'boolean',unit:''},
  ], 'balanced three phase 3ph abc acb three wire no neutral supply induction motor wattmeter'),
  'induction-motor': mod('Induction motor','M','Circuit elements',258,171,phases,{},[], 'three phase machine motor rotor dynamometer torque rpm abc wye delta'),
  'resistor': mod('Resistor','R','Circuit elements',164,108,pair,{resistance:1000},
    [num('resistance','Resistance','Ω',1,1e-9)], 'resistance ohms resistive load r'),
  'capacitor': mod('Capacitor','C','Circuit elements',164,108,pair,{capacitance:1e-6},
    [num('capacitance','Capacitance','µF',1e-6,1e-9)], 'capacitance microfarad uf capacitive load c'),
  'inductor': mod('Inductor','L','Circuit elements',164,108,pair,{inductance:0.1},
    [num('inductance','Inductance','mH',0.001,1e-9)], 'inductance mh millihenry coil choke inductive load l'),
  'transformer': mod('Transformer','T','Circuit elements',248,158,
    [{id:'h1',label:'H1'},{id:'h2',label:'H2'},{id:'x1',label:'X1'},{id:'x2',label:'X2'}],
    Object.fromEntries(Object.entries(TRANSFORMER).map(([key,p])=>[key,p.value])),[
      winding('ratio','Turns ratio, primary to secondary',': 1'),
      winding('primaryResistance','Primary resistance','Ω'),winding('secondaryResistance','Secondary resistance','Ω'),
      winding('primaryLeakage','Primary leakage','mH',0.001),winding('secondaryLeakage','Secondary leakage','mH',0.001),
      winding('magnetizingInductance','Magnetizing inductance','H'),winding('coreResistance','Core-loss resistance','Ω'),
    ], 'transformer single phase winding primary secondary turns ratio step up step down isolation mutual polarity dot regulation magnetizing'),
  'relay-coil': mod('Relay coil','K','Circuit elements',204,128,polar.map((p,i)=>({...p,id:i?'b':'a'})),{resistance:240,inductance:0.24},
    [num('resistance','Winding resistance','Ω',1,0.01,100000),num('inductance','Winding inductance','mH',0.001,0.001,100000)], 'relay solenoid winding transient coil switch clamp'),
  'switch': mod('Switch','S','Circuit elements',164,108,pair,{closed:false},
    [{key:'closed',label:'Closed',type:'boolean',unit:''}], 'spst single pole single throw open closed disconnect toggle'),
  'load-bank': mod('Switched resistive load','RL','Circuit elements',216,152,pair,
    {s1:false,s2:false,s3:false},[
      {key:'s1',label:'4.4 kΩ branch',type:'boolean',unit:''},
      {key:'s2',label:'2.2 kΩ branch',type:'boolean',unit:''},
      {key:'s3',label:'1.1 kΩ branch',type:'boolean',unit:''}
    ], 'load bank switch parallel resistance resistor training module'),
  'ground': mod('Ground','GND','Circuit elements',116,88,[{id:'g',label:'GND'}],{},[],
    'earth 0v common zero reference return gnd'),
  'voltmeter': mod('Voltmeter','VM','Instruments',184,126,polar,{loaded:false,inputResistance:10000000},[
    {key:'loaded',label:'Finite input resistance',type:'boolean',unit:''},
    num('inputResistance','Input resistance','MΩ',1000000,0.000001,1000000)
  ],
    'meter probe voltage potential difference parallel dmm instrument'),
  'ammeter': mod('Ammeter','AM','Instruments',184,126,polar,{},[],
    'meter probe current amperes amps series dmm instrument'),
  'wattmeter': mod('Wattmeter','WM','Instruments',248,153,
    [{id:'i+',label:'I+'},{id:'i-',label:'I−'},{id:'v+',label:'V+'},{id:'v-',label:'V−'}],{},[],
    'power meter watt vars volt amperes apparent reactive power factor p q s watts wattmeter'),
  'scope': mod('Oscilloscope','OSC','Instruments',216,152,
    [{id:'a+',label:'A+'},{id:'a-',label:'A−'},{id:'b+',label:'B+'},{id:'b-',label:'B−'}],{},[],
    'scope two channel dual trace waveform timebase oscilloscope signal osc'),
};
export const CATEGORIES = ['Sources','Circuit elements','Instruments'];

// Registry values are read-only templates: each placed module owns its parameters.
function freezeDeep(obj) {
  for (const value of Object.values(obj)) if (value && typeof value==='object' && !Object.isFrozen(value)) freezeDeep(value);
  return Object.freeze(obj);
}
freezeDeep(CATALOG);
Object.freeze(CATEGORIES);
