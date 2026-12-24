// Starter circuits use exactly the same parts, patch leads and editable state as a blank bench.
// No measurements are stored in a fixture. All instrument readings come from evaluateBench.
import {BAYS} from './rack24.mjs';

const module = (id, type, x, y, params = {}) => ({ id, type, x, y, rotation: 0, params });
const endpoint = (address) => {
  const [id, pin] = address.split('.');
  return { id, pin };
};
const leads = (pairs) => pairs.map(([a, b], index) => ({
  id: 'W' + (index + 1), from: endpoint(a), to: endpoint(b),
}));
const preset = (id, label, title, description, mode, frequency, build) => Object.freeze({
  id, label, title, description,
  make() {
    const { components, pairs, slots } = build();
    const board = { name: title, components, wires: leads(pairs), power: false, mode, frequency };
    if (!slots) return board;
    const mounted = components.map(c => {
      const slot = slots[c.id], bay = BAYS[slot];
      return { ...c, x: bay.x, y: bay.y, slot, freePose: { x: c.x, y: c.y, rotation: c.rotation } };
    });
    return { ...board, layout: 'rack', components: mounted };
  },
});

export const FIXTURES = Object.freeze([
  preset('divider', 'Voltage divider', 'DC voltage divider',
    'Switch on power. VM1 should read 6 V.',
    'dc', 50, () => ({
      components: [
        module('V1','dc-source',240,360,{voltage:12}),
        module('R1','resistor',420,200,{resistance:1000}),
        module('R2','resistor',680,200,{resistance:1000}),
        module('VM1','voltmeter',720,420),
        module('GND1','ground',500,500),
      ],
      pairs: [
        ['V1.p','R1.a'], ['R1.b','R2.a'], ['R2.a','VM1.p'],
        ['R2.b','VM1.n'], ['VM1.n','GND1.g'], ['GND1.g','V1.n'],
      ],
    })),
  preset('meter-loading', 'Voltmeter loading', 'Voltmeter input loading',
    'VM1 starts at 5 V. Enable finite input resistance to check meter loading.',
    'dc', 50, () => ({
      components: [
        module('V1','dc-source',240,360,{voltage:10}),
        module('R1','resistor',420,200,{resistance:1000000}),
        module('R2','resistor',680,200,{resistance:1000000}),
        module('VM1','voltmeter',720,420,{loaded:false,inputResistance:10000000}),
        module('GND1','ground',500,500),
      ],
      pairs: [
        ['V1.p','R1.a'], ['R1.b','R2.a'], ['R2.a','VM1.p'],
        ['R2.b','VM1.n'], ['VM1.n','GND1.g'], ['GND1.g','V1.n'],
      ],
    })),
  preset('parallel', 'Kirchhoff’s current law', 'Parallel branch currents',
    'Compare the supply current with the sum of the two branch currents.',
    'dc', 50, () => ({
      components: [
        module('V1','dc-source',140,320,{voltage:12}),
        module('AM1','ammeter',400,320),
        module('AM2','ammeter',650,160),
        module('AM3','ammeter',650,460),
        module('R1','resistor',920,160,{resistance:1000}),
        module('R2','resistor',920,460,{resistance:2000}),
        module('GND1','ground',440,620),
      ],
      pairs: [
        ['V1.p','AM1.p'], ['AM1.n','AM2.p'], ['AM1.n','AM3.p'],
        ['AM2.n','R1.a'], ['AM3.n','R2.a'], ['R1.b','R2.b'],
        ['R2.b','GND1.g'], ['GND1.g','V1.n'],
      ],
    })),
  preset('rc', 'RC low-pass filter', 'RC low-pass at cutoff',
    'Compare scope channels A (input) and B (capacitor voltage).',
    'ac', 1 / (2 * Math.PI * 1000 * 1e-6), () => ({
      components: [
        module('AC1','ac-source',200,340,{rms:5,phase:0}),
        module('R1','resistor',500,170,{resistance:1000}),
        module('C1','capacitor',800,280,{capacitance:1e-6}),
        module('OSC1','scope',500,420),
        module('GND1','ground',800,540),
      ],
      pairs: [
        ['AC1.p','R1.a'], ['R1.b','C1.a'], ['C1.b','GND1.g'],
        ['AC1.n','OSC1.a-'], ['OSC1.a-','OSC1.b-'], ['OSC1.b-','GND1.g'],
        ['AC1.p','OSC1.a+'], ['C1.a','OSC1.b+'],
      ],
    })),
  preset('rlc', 'Series resonance', 'Series RLC resonance',
    'Measure series current at resonance. Try half and twice the starting frequency.',
    'ac', 1 / (2 * Math.PI * Math.sqrt(.1 * 1e-6)), () => ({
      components: [
        module('AC1','ac-source',200,360,{rms:5,phase:0}),
        module('R1','resistor',360,180,{resistance:100}),
        module('L1','inductor',580,180,{inductance:.1}),
        module('C1','capacitor',800,180,{capacitance:1e-6}),
        module('AM1','ammeter',820,420),
        module('GND1','ground',530,480),
      ],
      pairs: [
        ['AC1.p','R1.a'], ['R1.b','L1.a'], ['L1.b','C1.a'],
        ['C1.b','AM1.p'], ['AM1.n','GND1.g'], ['GND1.g','AC1.n'],
      ],
    })),
  preset('wattmeter', 'AC power', 'AC power on a resistive load',
    'The current coil is in series; the voltage inputs are across the load. At 5 V RMS, 100 Ω dissipates 250 mW.',
    'ac', 60, () => ({
      components: [
        module('AC1','ac-source',160,338,{rms:5,phase:0}),
        module('WM1','wattmeter',485,205),
        module('R1','resistor',838,296,{resistance:100}),
        module('GND1','ground',565,493),
      ],
      pairs: [
        ['AC1.p','WM1.i+'], ['WM1.i-','R1.a'], ['R1.a','WM1.v+'],
        ['R1.b','WM1.v-'], ['R1.b','GND1.g'], ['GND1.g','AC1.n'],
      ],
    })),
  preset('ac3-delta', 'Unbalanced three-phase delta', 'Three-phase unbalanced delta',
    'At 24 V, WM1 reads 36 W and WM2 reads 48 W. Compare their sum with the resistor powers.',
    'ac', 50, () => ({
      components: [
        module('PS1','three-phase-source',120,110,{voltage:24,reverseSequence:false}),
        module('WM1','wattmeter',440,110), module('WM2','wattmeter',760,110),
        module('RAB','resistor',145,380,{resistance:12}),
        module('RBC','resistor',465,380,{resistance:24}),
        module('RCA','resistor',785,380,{resistance:48}),
        module('VM1','voltmeter',460,620),
      ],
      slots: {PS1:0, WM1:1, WM2:2, RAB:3, RBC:4, RCA:5, VM1:7},
      pairs: [
        ['PS1.a','WM1.i+'], ['WM1.i-','RAB.a'], ['RAB.a','WM1.v+'],
        ['PS1.b','WM2.i+'], ['WM2.i-','RAB.b'], ['RAB.b','WM2.v+'],
        ['RAB.b','RBC.a'], ['PS1.c','RBC.b'], ['RBC.b','RCA.a'], ['RCA.b','RAB.a'],
        ['RBC.b','WM1.v-'], ['RBC.b','WM2.v-'],
        ['RAB.a','VM1.p'], ['RBC.b','VM1.n'],
      ],
    })),
  preset('ac3-lowpf', 'Three-phase star at low power factor', 'Three-phase low power factor',
    'At 50 Hz one meter reads negative. Add the signed readings, then reverse the phase order.',
    'ac', 50, () => ({
      components: [
        module('PS1','three-phase-source',120,110,{voltage:24,reverseSequence:false}),
        module('WM1','wattmeter',440,110), module('WM2','wattmeter',760,110),
        module('RA','resistor',145,380,{resistance:12}),
        module('RB','resistor',465,380,{resistance:12}),
        module('RC','resistor',785,380,{resistance:12}),
        module('LA','inductor',145,620,{inductance:24/(2*Math.PI*50)}),
        module('LB','inductor',465,620,{inductance:24/(2*Math.PI*50)}),
        module('LC','inductor',785,620,{inductance:24/(2*Math.PI*50)}),
      ],
      slots: {PS1:0, WM1:1, WM2:2, RA:3, RB:4, RC:5, LA:6, LB:7, LC:8},
      pairs: [
        ['PS1.a','WM1.i+'], ['WM1.i-','RA.a'], ['RA.a','WM1.v+'], ['RA.b','LA.a'],
        ['PS1.b','WM2.i+'], ['WM2.i-','RB.a'], ['RB.a','WM2.v+'], ['RB.b','LB.a'],
        ['PS1.c','RC.a'], ['RC.a','WM1.v-'], ['RC.a','WM2.v-'], ['RC.b','LC.a'],
        ['LA.b','LB.b'], ['LB.b','LC.b'],
      ],
    })),
  preset('xfmr-ratio', 'Transformer voltage ratio', 'Transformer voltage ratio',
    'With no load, VM1 reads 240 V and VM2 just under 120 V. Change the supply voltage and compare the ratio.',
    'ac', 50, () => ({
      components: [
        module('AC1','ac-source',120,110,{rms:240,phase:0}), module('T1','transformer',440,110),
        module('VM1','voltmeter',440,380), module('VM2','voltmeter',780,380), module('GND1','ground',160,380),
      ],
      slots: {AC1:0, T1:1, VM1:4, VM2:5, GND1:3},
      pairs: [
        ['AC1.p','T1.h1'], ['AC1.n','T1.h2'], ['AC1.n','GND1.g'],
        ['T1.h1','VM1.p'], ['T1.h2','VM1.n'], ['T1.x1','VM2.p'], ['T1.x2','VM2.n'],
      ],
    })),
  preset('xfmr-polarity', 'Transformer polarity test', 'Transformer polarity test',
    'H1 joins X1, so VM1 reads the difference of the windings, about 120 V. Swap the leads at X1 and X2 to read the sum.',
    'ac', 50, () => ({
      components: [
        module('AC1','ac-source',120,110,{rms:240,phase:0}), module('T1','transformer',440,110),
        module('VM1','voltmeter',440,380), module('GND1','ground',160,380),
      ],
      slots: {AC1:0, T1:1, VM1:4, GND1:3},
      pairs: [
        ['AC1.p','T1.h1'], ['AC1.n','T1.h2'], ['AC1.n','GND1.g'],
        ['T1.h1','T1.x1'], ['T1.x2','VM1.p'], ['T1.h2','VM1.n'],
      ],
    })),
  preset('xfmr-open', 'Transformer open-circuit test', 'Transformer open-circuit test',
    'Rated voltage, secondary open. WM1 reads the core loss, about 12 W; AM1 reads the no-load current.',
    'ac', 50, () => ({
      components: [
        module('AC1','ac-source',120,110,{rms:240,phase:0}), module('WM1','wattmeter',440,110), module('T1','transformer',780,110),
        module('AM1','ammeter',440,380), module('VM1','voltmeter',780,380), module('GND1','ground',160,380),
      ],
      slots: {AC1:0, WM1:1, T1:2, GND1:3, AM1:4, VM1:5},
      pairs: [
        ['AC1.p','WM1.i+'], ['WM1.i-','AM1.p'], ['AM1.n','T1.h1'], ['T1.h2','AC1.n'], ['AC1.n','GND1.g'],
        ['T1.h1','WM1.v+'], ['T1.h2','WM1.v-'], ['T1.x1','VM1.p'], ['T1.x2','VM1.n'],
      ],
    })),
  preset('xfmr-short', 'Transformer short-circuit test', 'Transformer short-circuit test',
    'AM2 shorts the secondary, so the supply is only 11.5 V. WM1 reads the copper loss near rated current.',
    'ac', 50, () => ({
      components: [
        module('AC1','ac-source',120,110,{rms:11.5,phase:0}), module('WM1','wattmeter',440,110), module('T1','transformer',780,110),
        module('AM1','ammeter',440,380), module('AM2','ammeter',780,380), module('GND1','ground',160,380),
      ],
      slots: {AC1:0, WM1:1, T1:2, GND1:3, AM1:4, AM2:5},
      pairs: [
        ['AC1.p','WM1.i+'], ['WM1.i-','AM1.p'], ['AM1.n','T1.h1'], ['T1.h2','AC1.n'], ['AC1.n','GND1.g'],
        ['T1.h1','WM1.v+'], ['T1.h2','WM1.v-'], ['T1.x1','AM2.p'], ['AM2.n','T1.x2'],
      ],
    })),
  preset('xfmr-load', 'Transformer voltage regulation', 'Transformer voltage regulation',
    'S1 connects the load. Compare VM1 with the switch open and closed, then try an inductor or capacitor as the load.',
    'ac', 50, () => ({
      components: [
        module('AC1','ac-source',120,110,{rms:240,phase:0}), module('T1','transformer',440,110), module('GND1','ground',160,380),
        module('S1','switch',440,380,{closed:true}), module('AM1','ammeter',780,380),
        module('VM1','voltmeter',780,110), module('RL1','resistor',780,620,{resistance:60}),
      ],
      slots: {AC1:0, T1:1, VM1:2, GND1:3, S1:4, AM1:5, RL1:8},
      pairs: [
        ['AC1.p','T1.h1'], ['AC1.n','T1.h2'], ['AC1.n','GND1.g'],
        ['T1.x1','S1.a'], ['S1.b','AM1.p'], ['AM1.n','RL1.a'], ['RL1.b','T1.x2'],
        ['T1.x1','VM1.p'], ['T1.x2','VM1.n'],
      ],
    })),
  preset('switched-load', 'Switched resistive load', 'Switched resistive load',
    'Close the 4.4, 2.2 and 1.1 kΩ branches to add 5, 10 and 20 mA, respectively. An empty switch bank is open.',
    'dc', 50, () => ({
      components: [
        module('V1','dc-source',220,312,{voltage:22}),
        module('AM1','ammeter',485,176),
        module('RL1','load-bank',740,196,{s1:false,s2:false,s3:false}),
        module('VM1','voltmeter',730,424),
        module('GND1','ground',490,503),
      ],
      pairs: [
        ['V1.p','AM1.p'], ['AM1.n','RL1.a'], ['RL1.a','VM1.p'],
        ['RL1.b','VM1.n'], ['VM1.n','GND1.g'], ['GND1.g','V1.n'],
      ],
    })),
  preset('commission', 'Load bank with three meters', 'DC load-bank commissioning',
    'Read the three meters, then open the 1.1 kΩ branch.',
    'dc',50,()=>({
      components:[module('V1','dc-source',150,120,{voltage:22}),module('RL1','load-bank',530,125,{s1:true,s2:true,s3:true}),module('WM1','wattmeter',850,140),
      module('S1','switch',150,380,{closed:true}),module('AM1','ammeter',460,380),module('VM1','voltmeter',780,380),module('GND1','ground',500,600)],
      pairs:[['V1.p','S1.a'],['S1.b','AM1.p'],['AM1.n','WM1.i+'],['WM1.i-','RL1.a'],['RL1.b','V1.n'],['RL1.b','GND1.g'],['RL1.a','VM1.p'],['RL1.b','VM1.n'],['RL1.a','WM1.v+'],['RL1.b','WM1.v-']],
    })),
  preset('empty', 'Empty bench', 'Untitled bench', 'Choose a module from Equipment.',
    'dc', 50, () => ({components:[], pairs:[]})),
]);
