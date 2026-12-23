import test from 'node:test';
import assert from 'node:assert/strict';
import { solveDC, solveAC, SOLVER_LIMITS } from '../app/physics/linear.mjs';

function element(id, kind, a, b, value, params = {}) {
  return { id, kind, a, b, value, ...params };
}

function close(actual, expected, tolerance = 1e-11) {
  assert.ok(Math.abs(actual - expected) <= tolerance * Math.max(1, Math.abs(expected)), `Actual ${actual}; expected ${expected}`);
}

function complexClose(actual, re, im, tolerance) {
  close(actual.re, re, tolerance);
  close(actual.im, im, tolerance);
}

function kcl(parts, branch, ac) {
  const balances = new Map();
  let maxCurrent = 0;
  for (const { id, a, b } of parts) {
    const value = ac ? branch[id] : { re: branch[id], im: 0 };
    maxCurrent = Math.max(maxCurrent, Math.hypot(value.re, value.im));
    for (const [node, direction] of [[a, 1], [b, -1]]) {
      const sum = balances.get(node) ?? [0, 0];
      sum[0] += value.re * direction;
      sum[1] += value.im * direction;
      balances.set(node, sum);
    }
  }
  for (const [node, [re, im]] of balances) {
    assert.ok(Math.hypot(re, im) <= 2e-11 * maxCurrent, `KCL failed at ${node}: ${re} + j${im}`);
  }
}

test('DC divider follows Ohm’s law and the delivering source has negative a-to-b current', () => {
  const parts = [
    element('V1', 'V', 'input', '0', 9),
    element('R1', 'R', 'input', 'mid', 1000),
    element('R2', 'R', 'mid', '0', 2000),
  ];
  const { nodes, branches } = solveDC({ parts });
  assert.equal(nodes['0'], 0);
  close(nodes.input, 9);
  close(nodes.mid, 6);
  close(branches.R1, .003);
  close(branches.R2, .003);
  close(branches.V1, -.003);
  kcl(parts, branches, false);
});

test('DC branch orientation reverses voltage source polarity or indicated resistor current independently', () => {
  const parts = [
    element('V1', 'V', '0', 'n', 5),
    element('R1', 'R', 'n', '0', 1000),
    element('R2', 'R', '0', 'n', 1000),
  ];
  const { nodes, branches } = solveDC({ parts });
  close(nodes.n, -5);
  close(branches.R1, -.005);
  close(branches.R2, .005);
  close(branches.V1, -.01);
  kcl(parts, branches, false);
});

test('DC current source supplies parallel load in the a→b direction', () => {
  const parts = [
    element('I1', 'I', '0', 'n', .03),
    element('R1', 'R', 'n', '0', 100),
    element('R2', 'R', 'n', '0', 200),
  ];
  const { nodes, branches } = solveDC({ parts });
  close(nodes.n, 2);
  close(branches.I1, .03);
  close(branches.R1, .02);
  close(branches.R2, .01);
  kcl(parts, branches, false);
});

test('DC inductors have zero volts, capacitor current is zero, and source branch constraints can float between nodes', () => {
  const parts = [
    element('V1', 'V', 'high', 'low', 9),
    element('L1', 'L', 'low', 'mid', .1),
    element('R1', 'R', 'high', '0', 1000),
    element('R2', 'R', 'mid', '0', 2000),
    element('C1', 'C', 'high', '0', 1e-6),
  ];
  const { nodes, branches } = solveDC({ parts });
  close(nodes.high, 3);
  close(nodes.low, -6);
  close(nodes.mid, -6);
  close(branches.L1, -.003);
  assert.equal(branches.C1, 0);
  kcl(parts, branches, false);
});

test('RC low pass and high pass at the -3 dB crossover', () => {
  const r = 2000, c = .22e-6;
  const frequency = 1 / (2 * Math.PI * r * c);
  const v = element('V1', 'V', 'in', '0', 45, { acMag: 1 });
  for (const highPass of [false, true]) {
    const parts = [
      v,
      element('R1', 'R', highPass ? 'out' : 'in', highPass ? '0' : 'out', r),
      element('C1', 'C', highPass ? 'in' : 'out', highPass ? 'out' : '0', c),
    ];
    const { nodes, branches } = solveAC({ parts }, frequency);
    complexClose(nodes.in, 1, 0);
    complexClose(nodes.out, .5, highPass ? .5 : -.5);
    complexClose(branches.V1, -.5 / r, -.5 / r);
    kcl(parts, branches, true);
  }
});

test('RL series with 90° source, frequency offset, and complex current', () => {
  const r = 2000, l = .25, f = r / (Math.PI * l);
  const parts = [
    element('V1', 'V', 'source', '0', 0, { acMag: 2, acPhase: 90 }),
    element('L1', 'L', 'source', 'load', l),
    element('R1', 'R', 'load', '0', r),
  ];
  const { nodes, branches } = solveAC({ parts }, f);
  complexClose(nodes.source, 0, 2);
  complexClose(nodes.load, .8, .4);
  complexClose(branches.L1, .8 / r, .4 / r);
  kcl(parts, branches, true);
});

test('series RLC compares against closed form across the resonance', () => {
  const r = 330, c = 47e-9, l = .012, resonance = 1 / (2 * Math.PI * Math.sqrt(l * c));
  const parts = [
    element('V1', 'V', 'in', '0', 0, { acMag: 3 }),
    element('R1', 'R', 'in', 'x', r),
    element('L1', 'L', 'x', 'y', l),
    element('C1', 'C', 'y', '0', c),
  ];
  for (const f of [43, 800, resonance, 15e3, 33e3]) {
    const w = 2 * Math.PI * f;
    const x = w*l - 1/(w*c);
    const den = r*r + x*x;
    const { branches } = solveAC({ parts }, f);
    complexClose(branches.R1, 3*r/den, -3*x/den);
    kcl(parts, branches, true);
  }
});

test('AC source phases can add, cancel, and are independent from their DC values', () => {
  const parts = [
    element('V1', 'V', 'x', '0', 9, { acMag: 2, acPhase: 450 }),
    element('V2', 'V', 'y', 'x', 6, { acMag: 2, acPhase: -90 }),
    element('I1', 'I', '0', 'y', .001),
    element('R1', 'R', 'y', '0', 1000),
  ];
  const ac = solveAC({ parts }, 50);
  complexClose(ac.nodes.x, 0, 2);
  complexClose(ac.nodes.y, 0, 0);
  complexClose(ac.branches.I1, 0, 0);
  const dc = solveDC({ parts });
  close(dc.nodes.x, 9);
  close(dc.nodes.y, 15);
  close(dc.branches.I1, .001);
  kcl(parts, ac.branches, true);
  kcl(parts, dc.branches, false);
});

test('AC current source phase and capacitor impedance determine response without any voltage source', () => {
  const c = .1e-6, freq = 69, w = 2 * Math.PI * freq;
  const parts = [
    element('I1', 'I', '0', 'n', 5, { acMag: .01, acPhase: -90 }),
    element('C1', 'C', 'n', '0', c),
  ];
  const { nodes, branches } = solveAC({ parts }, freq);
  complexClose(nodes.n, -.01 / (w*c), 0);
  complexClose(branches.C1, 0, -.01);
  kcl(parts, branches, true);
  assert.throws(() => solveDC({ parts }), /Floating.*DC.*Capacitors/i);
});

test('lossless, exactly resonant LC parallel tank gives no invented voltage', () => {
  const l = 9e-3, c = 7e-9;
  const parts = [
    element('I1', 'I', '0', 'n', 0, { acMag: .001 }),
    element('L1', 'L', 'n', '0', l),
    element('C1', 'C', 'n', '0', c),
  ];
  assert.throws(() => solveAC({ parts }, 1 / (2 * Math.PI * Math.sqrt(l * c))), /no reliable unique solution|singular/i);
  const f = 1 / (2 * Math.PI * Math.sqrt(l * c));
  const damped = solveAC({ parts: [...parts, element('R1', 'R', 'n', '0', 1000)] }, f);
  complexClose(damped.nodes.n, 1, 0);
});

test('series and open ideal voltage branch currents are unambiguous, loops are not', () => {
  const source = element('V1', 'V', 'n', '0', 10);
  close(solveDC({ parts: [source] }).branches.V1, 0);
  assert.throws(() => solveDC({ parts: [source, element('short', 'L', 'n', '0', 1e-3)] }), /voltage-constraint loop/i);
  assert.throws(() => solveDC({ parts: [source, element('V2', 'V', 'n', '0', 10)] }), /redundant or inconsistent/i);
  assert.throws(() => solveDC({ parts: [source, element('V3', 'V', '0', '0', 10)] }), /voltage-constraint loop/i);
});

test('diagnostics distinguish empty, no ground, floating, duplicate and invalid numeric configuration', () => {
  assert.throws(() => solveDC({ parts: [] }), /empty/i);
  assert.throws(() => solveDC({ parts: [element('R1', 'R', 'a', 'b', 100)] }), /missing ground/i);
  assert.throws(() => solveAC({ parts: [element('I1', 'I', 'a', '0', 1)] }, 60), /Floating.*AC/i);
  assert.throws(() => solveDC({ parts: [element('R1', 'R', 'a', '0', 100), element('R1', 'R', 'a', '0', 10)] }), /duplicate/i);
  assert.throws(() => solveDC({ parts: [element('R1', 'R', 'a', '', 100)] }), /disconnected/i);
  assert.throws(() => solveDC({ parts: [element('R1', 'R', 'a', '0', Infinity)] }), /finite/i);
  assert.throws(() => solveDC({ parts: [element('R1', 'R', 'a', '0', 0)] }), /wire/i);
  assert.throws(() => solveAC({ parts: [element('I1', 'I', 'a', '0', 1)] }, 0), /frequency/i);
  assert.throws(() => solveAC({ parts: [element('V1', 'V', 'a', '0', 1, { acMag: -2 })] }, 60), /magnitude/i);
  assert.throws(() => solveDC({ parts: [element('D1', 'D', 'a', '0', 5)] }), /not a supported component/i);
});

test('all-ground passive/current branches and imported ID edge cases stay unambiguous', () => {
  const { nodes, branches } = solveDC({ parts: [
    element('__proto__', 'I', '0', '0', 2),
    element('constructor', 'R', '0', '0', 10),
  ] });
  assert.deepEqual(nodes, { '0': 0 });
  assert.equal(branches.__proto__, 2);
  assert.equal(branches.constructor, 0);
  assert.equal(Object.getPrototypeOf(branches), Object.prototype);
  const renamed = solveDC({ parts: [element('v', 'V', '__proto__', '0', 2)] });
  assert.equal(renamed.nodes.__proto__, 2);
});

test('large ladder checks edge-of-scope and insertion order without quantizing values', () => {
  const sections = SOLVER_LIMITS.nodes - 2;
  const parts = [element('V1', 'V', 'start', '0', 100)];
  for (let i = 0; i <= sections; i++) {
    parts.push(element(`R${i}`, 'R', i === 0 ? 'start' : `n${i}`, i === sections ? '0' : `n${i+1}`, 10));
  }
  const forward = solveDC({ parts });
  const reversed = solveDC({ parts: [...parts].reverse() });
  for (let i = 0; i <= sections; i++) {
    close(forward.branches[`R${i}`], 10 / (sections + 1));
    close(reversed.branches[`R${i}`], forward.branches[`R${i}`]);
  }
  kcl(parts, forward.branches, false);
  assert.throws(() => solveDC({ parts: [...parts, element('Rextra', 'R', 'last', '0', 1)] }), /distinct nodes/i);
});
