/**
 * Dependency-free modified nodal analysis for ideal, linear educational circuits.
 * SI units; node '0' is the voltage reference. Branch current flows a → b.
 * AC is a peak phasor, with exp(jωt) convention and source phase in degrees.
 * A transformer 'T' has windings a→b and c→d and reports two branch currents,
 * each into its dotted terminal: its id for a→b and id + ':2' for c→d.
 */
import { transformerImpedance } from './transformer.mjs';
export const SOLVER_LIMITS = Object.freeze({
  parts: 256, nodes: 128, minimumPassiveValue: 1e-12, maximumPassiveValue: 1e15,
  maximumSourceMagnitude: 1e12, minimumFrequencyHz: 1e-6, maximumFrequencyHz: 1e9,
});

const SUPPORTED = new Set(['R', 'L', 'C', 'V', 'I', 'T']);
const PIVOT_LIMIT = 2e-13;

function fail(message) {
  throw new Error(message);
}

function label(value) {
  return typeof value === 'string' && value.length <= 128 && value.trim().length > 0;
}

function validate(circuit) {
  if (!circuit || !Array.isArray(circuit.parts)) fail('The circuit must have a parts array.');
  if (!circuit.parts.length) fail('The circuit is empty. Add parts, connect them, and set a ground reference.');
  if (circuit.parts.length > SOLVER_LIMITS.parts) fail(`This solver supports up to ${SOLVER_LIMITS.parts} parts.`);
  const ids = new Set();
  const nodes = new Set();
  for (const part of circuit.parts) {
    if (!part || !label(part.id)) fail('Every part needs a nonempty, unique ID (up to 128 characters).');
    const { id, kind, a, b, value, acMag, acPhase } = part;
    if (ids.has(id)) fail(`Duplicate part ID: "${id}".`);
    ids.add(id);
    if (!SUPPORTED.has(kind)) fail(`"${id}" is not a supported component. Use R, L, C, V, or I.`);
    if (!label(a) || !label(b)) fail(`"${id}" has a disconnected or invalid terminal. Connect both terminals.`);
    nodes.add(a);
    nodes.add(b);
    if (kind === 'T') {
      if (!label(part.c) || !label(part.d)) fail(`"${id}" has a disconnected or invalid terminal. Connect both windings.`);
      nodes.add(part.c);
      nodes.add(part.d);
      for (const key of ['ratio', 'r1', 'r2', 'core', 'magnetizing']) {
        const v = part[key];
        if (!Number.isFinite(v) || v < SOLVER_LIMITS.minimumPassiveValue || v > SOLVER_LIMITS.maximumPassiveValue) {
          fail(`"${id}" needs a positive finite ${key}.`);
        }
      }
      for (const key of ['leak1', 'leak2']) {
        if (!Number.isFinite(part[key]) || part[key] < 0 || part[key] > SOLVER_LIMITS.maximumPassiveValue) {
          fail(`"${id}" needs a finite, nonnegative ${key}.`);
        }
      }
      continue;
    }
    if (!Number.isFinite(value)) fail(`"${id}" needs a finite numerical value in SI units.`);
    if (kind === 'V' || kind === 'I') {
      if (Math.abs(value) > SOLVER_LIMITS.maximumSourceMagnitude) {
        fail(`"${id}" exceeds the maximum source magnitude of 1e12 SI units.`);
      }
      if (acMag !== undefined && (!Number.isFinite(acMag) || acMag < 0 || acMag > SOLVER_LIMITS.maximumSourceMagnitude)) {
        fail(`"${id}" needs an AC magnitude from 0 to 1e12 in peak SI units.`);
      }
      if (acPhase !== undefined && !Number.isFinite(acPhase)) fail(`"${id}" needs a finite AC phase in degrees.`);
    } else if (value < SOLVER_LIMITS.minimumPassiveValue || value > SOLVER_LIMITS.maximumPassiveValue) {
      fail(`"${id}" needs a value from 1e-12 to 1e15 in SI units. Model a wire by joining nodes.`);
    }
  }
  if (!nodes.has('0')) fail('Missing ground (node 0). Connect a ground reference before taking measurements.');
  if (nodes.size > SOLVER_LIMITS.nodes) fail(`This solver supports up to ${SOLVER_LIMITS.nodes} distinct nodes, including ground.`);
  return [...nodes];
}

function unionFind(nodes) {
  const parent = new Map(nodes.map(node => [node, node]));
  function root(node) {
    if (parent.get(node) !== node) parent.set(node, root(parent.get(node)));
    return parent.get(node);
  }
  return {
    root,
    join(a, b) {
      const left = root(a), right = root(b);
      if (left === right) return false;
      parent.set(left, right);
      return true;
    },
  };
}

function voltageConstraint(part, ac) {
  return part.kind === 'V' || (!ac && part.kind === 'L');
}

function validateTopology(parts, nodes, ac) {
  const reference = unionFind(nodes);
  const constraints = unionFind(nodes);
  for (const part of parts) {
    const { a, b, kind, id } = part;
    if (voltageConstraint(part, ac)) {
      if (!constraints.join(a, b)) {
        fail(`Ideal voltage-constraint loop at "${id}". Its voltage conditions are redundant or inconsistent, so there is no unique solution for all branch currents. Remove the loop or model a nonzero series resistance.`);
      }
      reference.join(a, b);
    } else if (kind === 'T') {
      // Each winding conducts, but the two are joined only by flux.
      reference.join(a, b);
      reference.join(part.c, part.d);
    } else if (kind === 'R' || (ac && (kind === 'C' || kind === 'L'))) {
      reference.join(a, b);
    }
  }
  const ground = reference.root('0');
  const floating = nodes.filter(node => reference.root(node) !== ground);
  if (floating.length) {
    const sample = floating.slice(0, 5).map(node => `"${node}"`).join(', ');
    const extra = floating.length > 5 ? ` (and ${floating.length - 5} more)` : '';
    const condition = ac ? 'Ideal current sources do not set a node voltage.' :
      'Capacitors are open in DC, and ideal current sources do not set a node voltage.';
    fail(`Floating node${floating.length === 1 ? '' : 's'}: ${sample}${extra}. No ${ac ? 'AC' : 'DC'} path to ground. ${condition}`);
  }
}

function sourceValue(part, ac) {
  if (!ac) return [part.value, 0];
  const theta = ((part.acPhase ?? 0) % 360) * Math.PI / 180;
  const mag = part.acMag ?? 0;
  return [mag * Math.cos(theta), mag * Math.sin(theta)];
}

function admittance(part, ac, omega) {
  if (part.kind === 'R') return [1 / part.value, 0];
  if (part.kind === 'L' && ac) return [0, -1 / (omega * part.value)];
  if (part.kind === 'C' && ac) return [0, omega * part.value];
  return [0, 0];
}

// Real coefficients use the same layout (the optional imaginary buffer is zero).
// Rows before `nodeRows` balance currents; the rest balance voltages.
function solveSystem(real, imag, stampScale, rhsReal, rhsImag, dimension, nodeRows) {
  const n = dimension;
  if (!n) return [new Float64Array(0), new Float64Array(0)];
  const originalRe = real.slice();
  const originalIm = imag.slice();
  const originalBR = rhsReal.slice();
  const originalBI = rhsImag.slice();
  const columnScale = new Float64Array(n);
  for (let col = 0; col < n; col++) {
    let scale = 0;
    for (let row = 0; row < n; row++) {
      const index = row * n + col;
      scale = Math.max(scale, stampScale[index]);
    }
    if (!scale) fail('The circuit equations are singular. Check open connections and ideal source loops.');
    columnScale[col] = scale;
  }

  // Equilibrate columns and rows before pivoting. This changes variable units,
  // not the electrical solution; verify the residual on the unscaled equations.
  for (let row = 0; row < n; row++) {
    let scale = 0;
    for (let col = 0; col < n; col++) {
      const index = row * n + col;
      real[index] /= columnScale[col];
      imag[index] /= columnScale[col];
      scale = Math.max(scale, stampScale[index] / columnScale[col]);
    }
    if (!scale) fail('The circuit equations are singular. Check open connections and ideal source loops.');
    for (let col = 0; col < n; col++) {
      const index = row * n + col;
      real[index] /= scale;
      imag[index] /= scale;
    }
    rhsReal[row] /= scale;
    rhsImag[row] /= scale;
  }

  for (let col = 0; col < n; col++) {
    let pivot = col, best = 0;
    for (let row = col; row < n; row++) {
      const off = row * n + col;
      const mag = Math.hypot(real[off], imag[off]);
      if (mag > best) { pivot = row; best = mag; }
    }
    if (best < PIVOT_LIMIT) {
      fail('The circuit has no reliable unique solution at this setting. Check for ideal constraints, exact resonance, or nearly disconnected paths.');
    }
    if (pivot !== col) {
      for (let j = col; j < n; j++) {
        const a = col * n + j, b = pivot * n + j;
        [real[a], real[b]] = [real[b], real[a]];
        [imag[a], imag[b]] = [imag[b], imag[a]];
      }
      [rhsReal[col], rhsReal[pivot]] = [rhsReal[pivot], rhsReal[col]];
      [rhsImag[col], rhsImag[pivot]] = [rhsImag[pivot], rhsImag[col]];
    }
    const diag = col * n + col;
    const pr = real[diag], pi = imag[diag], divisor = pr * pr + pi * pi;
    for (let row = col + 1; row < n; row++) {
      const off = row * n + col;
      const ar = real[off], ai = imag[off];
      if (ar === 0 && ai === 0) continue;
      const fr = (ar * pr + ai * pi) / divisor, fi = (ai * pr - ar * pi) / divisor;
      real[off] = 0;
      imag[off] = 0;
      for (let j = col + 1; j < n; j++) {
        const target = row * n + j, reference = col * n + j;
        const rr = real[reference], ri = imag[reference];
        real[target] -= fr * rr - fi * ri;
        imag[target] -= fr * ri + fi * rr;
      }
      rhsReal[row] -= fr * rhsReal[col] - fi * rhsImag[col];
      rhsImag[row] -= fr * rhsImag[col] + fi * rhsReal[col];
    }
  }

  const xr = new Float64Array(n), xi = new Float64Array(n);
  for (let row = n - 1; row >= 0; row--) {
    let r = rhsReal[row], i = rhsImag[row];
    for (let col = row + 1; col < n; col++) {
      const index = row * n + col;
      r -= real[index] * xr[col] - imag[index] * xi[col];
      i -= real[index] * xi[col] + imag[index] * xr[col];
    }
    const index = row * n + row;
    const a = real[index], b = imag[index], d = a * a + b * b;
    xr[row] = (r * a + i * b) / d;
    xi[row] = (i * a - r * b) / d;
  }
  for (let index = 0; index < n; index++) {
    xr[index] /= columnScale[index];
    xi[index] /= columnScale[index];
    if (!Number.isFinite(xr[index]) || !Number.isFinite(xi[index])) fail('Non-finite solution. Check component values and analysis settings.');
  }
  const residuals = new Float64Array(n), scales = new Float64Array(n);
  for (let row = 0; row < n; row++) {
    let residualR = -originalBR[row], residualI = -originalBI[row];
    let scale = Math.hypot(residualR, residualI);
    for (let col = 0; col < n; col++) {
      const index = row * n + col;
      const rr = originalRe[index] * xr[col] - originalIm[index] * xi[col];
      const ri = originalRe[index] * xi[col] + originalIm[index] * xr[col];
      residualR += rr;
      residualI += ri;
      scale += stampScale[index] * Math.hypot(xr[col], xi[col]);
    }
    residuals[row] = Math.hypot(residualR, residualI);
    scales[row] = scale;
  }
  // A quantity that is exactly zero, such as the drop across an ammeter, has no
  // size of its own. Rounding there is judged against the largest like quantity.
  for (const [from, to] of [[0, nodeRows], [nodeRows, n]]) {
    let largest = 0;
    for (let row = from; row < to; row++) largest = Math.max(largest, scales[row]);
    for (let row = from; row < to; row++) {
      if (!Number.isFinite(scales[row]) || residuals[row] > Math.max(1e-9 * scales[row], 1e-14 * largest)) {
        fail('The circuit solution failed a numerical accuracy check. Try less extreme component values or check the circuit topology.');
      }
    }
  }
  return [xr, xi];
}

function solve(circuit, ac, frequencyHz) {
  const nodes = validate(circuit);
  const { parts } = circuit;
  validateTopology(parts, nodes, ac);
  const omega = ac ? 2 * Math.PI * frequencyHz : 0;
  const nodeIndex = new Map(nodes.filter(node => node !== '0').map((node, index) => [node, index]));
  const branchIndex = new Map(parts.flatMap(part => part.kind === 'T' ? [part.id, part.id + ':2'] :
    voltageConstraint(part, ac) ? [part.id] : []).map((id, index) => [id, nodeIndex.size + index]));
  const n = nodeIndex.size + branchIndex.size;
  const real = new Float64Array(n * n), imag = new Float64Array(n * n);
  const stampScale = new Float64Array(n * n);
  const rhsReal = new Float64Array(n), rhsImag = new Float64Array(n);
  function matrix(row, col, re, im = 0) {
    if (row === undefined || col === undefined) return;
    const index = row * n + col;
    real[index] += re;
    imag[index] += im;
    stampScale[index] += Math.hypot(re, im);
  }
  function rhs(row, re, im = 0) {
    if (row === undefined) return;
    rhsReal[row] += re;
    rhsImag[row] += im;
  }
  for (const part of parts) {
    const a = nodeIndex.get(part.a), b = nodeIndex.get(part.b);
    if (part.kind === 'T') {
      const c = nodeIndex.get(part.c), d = nodeIndex.get(part.d);
      const j = branchIndex.get(part.id), k = branchIndex.get(part.id + ':2');
      const [z11, z12, z22] = transformerImpedance(part, omega);
      for (const [plus, minus, row] of [[a, b, j], [c, d, k]]) {
        matrix(plus, row, 1);
        matrix(minus, row, -1);
        matrix(row, plus, 1);
        matrix(row, minus, -1);
      }
      matrix(j, j, -z11[0], -z11[1]);
      matrix(j, k, -z12[0], -z12[1]);
      matrix(k, j, -z12[0], -z12[1]);
      matrix(k, k, -z22[0], -z22[1]);
    } else if (voltageConstraint(part, ac)) {
      const k = branchIndex.get(part.id);
      matrix(a, k, 1);
      matrix(b, k, -1);
      matrix(k, a, 1);
      matrix(k, b, -1);
      if (part.kind === 'V') rhs(k, ...sourceValue(part, ac));
    } else if (a !== b) {
      if (part.kind === 'I') {
        const [re, im] = sourceValue(part, ac);
        rhs(a, -re, -im);
        rhs(b, re, im);
      } else {
        const [re, im] = admittance(part, ac, omega);
        matrix(a, a, re, im);
        matrix(b, b, re, im);
        matrix(a, b, -re, -im);
        matrix(b, a, -re, -im);
      }
    }
  }

  const [xr, xi] = solveSystem(real, imag, stampScale, rhsReal, rhsImag, n, nodeIndex.size);
  function format(re, im) {
    if (!Number.isFinite(re) || !Number.isFinite(im)) fail('A branch measurement overflowed. Check component values.');
    return ac ? { re: re || 0, im: im || 0 } : (re || 0);
  }
  const voltages = Object.fromEntries(nodes.map(node => {
    const index = nodeIndex.get(node);
    return [node, index === undefined ? format(0, 0) : format(xr[index], xi[index])];
  }));
  const branches = Object.fromEntries(parts.flatMap(part => {
    if (part.kind !== 'T') return [branchCurrent(part)];
    return [part.id, part.id + ':2'].map(id => [id, format(xr[branchIndex.get(id)], xi[branchIndex.get(id)])]);
  }));
  function branchCurrent(part) {
    if (part.kind === 'I') return [part.id, format(...sourceValue(part, ac))];
    if (voltageConstraint(part, ac)) {
      const index = branchIndex.get(part.id);
      return [part.id, format(xr[index], xi[index])];
    }
    const a = nodeIndex.get(part.a), b = nodeIndex.get(part.b);
    const vr = (xr[a] ?? 0) - (xr[b] ?? 0);
    const vi = (xi[a] ?? 0) - (xi[b] ?? 0);
    const [yr, yi] = admittance(part, ac, omega);
    return [part.id, format(vr * yr - vi * yi, vr * yi + vi * yr)];
  }
  return { nodes: voltages, branches };
}

/** Solve the DC operating point. Capacitors are open and inductors are ideal shorts. */
export function solveDC(circuit) {
  return solve(circuit, false, 0);
}

/** Solve one AC frequency. Returns complex phasors {re, im}, in peak V and A. */
export function solveAC(circuit, frequencyHz) {
  if (!Number.isFinite(frequencyHz) || frequencyHz < SOLVER_LIMITS.minimumFrequencyHz ||
      frequencyHz > SOLVER_LIMITS.maximumFrequencyHz) {
    fail('AC frequency must be a finite value from 1e-6 to 1e9 Hz.');
  }
  return solve(circuit, true, frequencyHz);
}
