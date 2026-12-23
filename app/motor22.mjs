// Balanced steady-state induction-machine T model. Reactances specified at 50 Hz.
// Reference: J. Kirtley, MIT 6.685, course notes 8, induction-machine transformer model.
import { MOTOR_START, MOTOR_RUN_DEFAULT, parseMotorRun } from './motor22-settings.mjs';
export { MOTOR_START };
export const MOTOR_PRESET = Object.freeze({statorR: 2.2, rotorR: 1.7, statorX50: 2.5, rotorX50: 2.5, magnetizingX50: 55});
const root3 = Math.sqrt(3);
const plus = ([ar, ai], [br, bi]) => [ar + br, ai + bi];
const times = ([ar, ai], [br, bi]) => [ar * br - ai * bi, ai * br + ar * bi];
const div = ([ar, ai], [br, bi]) => {
  const d = br * br + bi * bi;
  return [(ar * br + ai * bi) / d, (ai * br - ar * bi) / d];
};
const mag2 = ([r, i]) => r * r + i * i;
const mag = (z) => Math.sqrt(mag2(z));
const polar = (r, a) => [r * Math.cos(a), r * Math.sin(a)];
const deg = (radian) => ((radian * 180 / Math.PI + 540) % 360) - 180;
function bounded(value, min, max, name) {
  if (!(Number.isFinite(value) && value >= min && value <= max)) throw new RangeError(`${name} must be between ${min} and ${max}.`);
  return value;
}

function setup(options) {
  const {lineV, frequency, poles, connection} = {...MOTOR_START, ...options};
  bounded(lineV, 0, 600, 'Line voltage');
  bounded(frequency, 20, 100, 'Frequency');
  if (![2, 4, 6, 8].includes(poles)) throw new RangeError('Use 2, 4, 6, or 8 poles.');
  if (!['wye', 'delta'].includes(connection)) throw new RangeError('Choose wye or delta.');
  const {statorR, rotorR, statorX50, rotorX50, magnetizingX50} = {...MOTOR_PRESET, ...options?.parameters};
  for (const [label, value] of Object.entries({statorR, rotorR, statorX50, rotorX50, magnetizingX50})) bounded(value, 0.001, 10000, label);
  const z1 = [statorR, statorX50 * frequency / 50];
  const zm = [0, magnetizingX50 * frequency / 50];
  const x2 = rotorX50 * frequency / 50;
  const syncRpm = 120 * frequency / poles;
  const syncRad = syncRpm * 2 * Math.PI / 60;
  const phaseV = lineV / (connection === 'wye' ? root3 : 1);
  const zTh = div(times(z1, zm), plus(z1, zm));
  const vTh = div(times([phaseV, 0], zm), plus(z1, zm));
  const criticalSlip = Math.min(1, rotorR / Math.hypot(zTh[0], zTh[1] + x2));
  return {lineV, frequency, poles, connection, statorR, rotorR, z1, zm, x2, syncRpm, syncRad, phaseV, criticalSlip, zTh, vTh};
}

function torqueAt(s, m) {
  const {rotorR, zTh, vTh, x2, syncRad} = m;
  // This rearrangement avoids dividing by slip and gives a stable limit at s = 0.
  return 3 * mag2(vTh) * rotorR * s / ((rotorR + zTh[0] * s) ** 2 + ((zTh[1] + x2) * s) ** 2) / syncRad;
}

function point(m, slip) {
  const {lineV, phaseV, connection, syncRpm, syncRad, z1, zm, x2, rotorR, statorR, criticalSlip} = m;
  const admittanceRotor = div([slip, 0], [rotorR, slip * x2]);
  const zParallel = div([1, 0], plus(div([1, 0], zm), admittanceRotor));
  const i1 = div([phaseV, 0], plus(z1, zParallel));
  const i2 = times(times(i1, zParallel), admittanceRotor);
  const statorCopperW = 3 * statorR * mag2(i1);
  const rotorCopperW = 3 * rotorR * mag2(i2);
  const torqueNm = torqueAt(slip, m);
  const airGapW = torqueNm * syncRad;
  const shaftW = airGapW * (1 - slip);
  const realW = 3 * phaseV * i1[0];
  const reactiveVar = -3 * phaseV * i1[1];
  const phaseA = mag(i1);
  const lineA = phaseA * (connection === 'wye' ? 1 : root3);
  const apparentVA = root3 * lineV * lineA;
  const iAngle = Math.atan2(i1[1], i1[0]);

  return {
    slip, lineV, phaseV, lineA, phaseA, rpm: syncRpm * (1 - slip), syncRpm, torqueNm,
    breakdownNm: torqueAt(criticalSlip, m), breakdownSlip: criticalSlip, lockedRotorNm: torqueAt(1, m),
    shaftW, realW, reactiveVar, apparentVA, powerFactor: apparentVA ? realW / apparentVA : null,
    efficiency: realW ? shaftW / realW : null,
    airGapW, statorCopperW, rotorCopperW,
    // Positive ABC; V_AN is a virtual line-neutral voltage reference even in delta.
    phases: [0, -2 * Math.PI / 3, 2 * Math.PI / 3].map((angle, index) => {
      const neutralV = lineV / root3;
      const angleV = angle + (connection === 'delta' ? Math.PI / 6 : 0);
      return {line: 'ABC'[index], winding: (connection === 'wye' ? ['A–N', 'B–N', 'C–N'] : ['A–B', 'B–C', 'C–A'])[index],
        windingV: phaseV, windingVAngle: phaseV ? deg(angleV) : null,
        lineNeutralV: neutralV, lineNeutralVAngle: neutralV ? deg(angle) : null,
        lineA, lineAAngle: lineA ? deg(angle + iAngle) : null,
        linePhasor: polar(lineA, angle + iAngle)};
    }),
  };
}

export function solveInductionMotor(options = {}) {
  return point(setup(options), bounded(options.slip ?? 0.04, 0, 1, 'Slip'));
}

export function solveDynamometer(options = {}) {
  const m = setup(options);
  const loadNm = bounded(options.loadNm ?? 8, 0, 500000, 'Brake torque');
  const peak = torqueAt(m.criticalSlip, m);
  if (!m.lineV || loadNm > peak) return {operating: null, status: !m.lineV ? 'deenergized' : 'overload', loadNm, limitNm: peak, canStart: false};
  const locked = torqueAt(1, m);
  const marginal = Math.abs(loadNm - peak) < 1e-9 * Math.max(1, peak);
  let low = 0, high = m.criticalSlip;
  for (let step = 0; step < 56; step++) {
    const center = (low + high) / 2;
    if (torqueAt(center, m) < loadNm) low = center;
    else high = center;
  }
  const slip = loadNm === 0 ? 0 : marginal ? m.criticalSlip : (high + low) / 2;
  return {operating: point(m, slip), status: marginal ? 'breakdown-limit' : 'running', loadNm, limitNm: peak, canStart: loadNm < locked};
}

export function torqueCurve(options = {}, steps = 120) {
  const m = setup(options);
  bounded(steps, 2, 240, 'Samples');
  if (!Number.isInteger(steps)) throw new RangeError('Samples must be a whole number.');
  const slips = Array.from({length: steps + 1}, (_, i) => i / steps);
  if (!slips.includes(m.criticalSlip)) slips.push(m.criticalSlip);
  return slips.sort((a, b) => b - a).map((s) => ({rpm: m.syncRpm * (1 - s), torqueNm: torqueAt(s, m)}));
}

// One rectangular data table: curve samples share the experiment settings;
// the optional operating row adds the exact point and its measured quantities.
export function motorCSV(options = {}, mode = 'load', steps = 120) {
  if (!['load', 'slip'].includes(mode)) throw new RangeError('Choose a load or slip experiment.');
  const settings = setup(options);
  const result = mode === 'load' ? solveDynamometer(options) : {
    operating: solveInductionMotor(options), status: settings.lineV ? 'slip-set' : 'deenergized',
  };
  const {lineV, frequency, poles, connection, statorR, rotorR, z1, x2, zm} = settings;
  const headers = ['row_type', 'model', 'mode', 'status', 'connection', 'line_voltage_v_rms',
    'frequency_hz', 'poles', 'stator_r_ohm', 'rotor_r_referred_ohm', 'stator_x_ohm', 'rotor_x_referred_ohm',
    'magnetizing_x_ohm', 'brake_torque_nm', 'speed_rpm', 'slip_fraction', 'motor_torque_nm',
    'line_current_a_rms', 'input_w', 'developed_shaft_w', 'power_factor'];
  const meta = ['balanced-induction-t', mode, result.status, connection, lineV, frequency, poles,
    statorR, rotorR, z1[1], x2, zm[1], result.loadNm];
  const rows = torqueCurve(options, steps).map(({rpm, torqueNm}) =>
    ['curve', ...meta, rpm, 1 - rpm / settings.syncRpm, torqueNm, null, null, null, null]);
  if (result.operating && lineV) {
    const op = result.operating;
    rows.push(['operating', ...meta, op.rpm, op.slip, op.torqueNm, op.lineA, op.realW, op.shaftW, op.powerFactor]);
  }
  return [headers, ...rows].map(row => row.join(',')).join('\r\n') + '\r\n';
}

const number = (value, digits = 1) => value == null || !Number.isFinite(value) ? '—' : new Intl.NumberFormat('en', {maximumFractionDigits: digits}).format(value);
const axisNum = (n) => number(n, n < 1 ? 2 : n < 10 ? 1 : 0);
function curveHTML(input, op, brake) {
  const points = torqueCurve(input);
  const ymax = Math.max(1, ...points.map((p) => p.torqueNm)) * 1.12;
  const maxRpm = points.at(-1).rpm;
  const x = (rpm) => 51 + 387 * rpm / maxRpm;
  const y = (torque) => 144 - 116 * torque / ymax;
  return `<svg class="motor22-chart" viewBox="0 0 454 181" role="img" aria-label="Torque (N·m) versus speed (rpm). Synchronous speed ${number(maxRpm, 0)} RPM. ${op ? `Operating point ${number(op.rpm, 0)} RPM, ${number(op.torqueNm, 2)} newton metres.` : 'No operating point.'}">
  ${[0, 1, 2, 3, 4].map((i) => `<line x1="51" x2="438" y1="${y(i * ymax / 4)}" y2="${y(i * ymax / 4)}" class="motor22-grid"/><text x="43" y="${y(i * ymax / 4) + 4}" text-anchor="end">${axisNum(i * ymax / 4)}</text><text x="${x(i * maxRpm / 4)}" y="161" text-anchor="middle">${axisNum(i * maxRpm / 4)}</text>`).join('')}
  <text x="51" y="16">Torque · N·m</text><text x="246" y="178" text-anchor="middle">Speed · rpm</text>
  <path d="M51 28V144H438" fill="none" class="motor22-axis"/>
  <path d="${points.map((p, i) => `${i ? 'L' : 'M'}${x(p.rpm).toFixed(2)} ${y(p.torqueNm).toFixed(2)}`).join(' ')}" fill="none" class="motor22-curve"/>
  ${brake == null || brake > ymax ? '' : `<line x1="51" x2="438" y1="${y(brake)}" y2="${y(brake)}" class="motor22-brake"/>`}
  ${op ? `<circle cx="${x(op.rpm)}" cy="${y(op.torqueNm)}" r="5" class="motor22-point"/>` : ''}
  </svg>`;
}

function phaseHTML(op) {
  const pointAt = (angle, radius) => {const a = angle * Math.PI / 180; return [79 + radius * Math.cos(a), 78 - radius * Math.sin(a)];};
  const arrows = op.phases.map(({winding, windingVAngle, lineAAngle, line}, index) => {
    if (windingVAngle == null || lineAAngle == null) return '';
    const v = pointAt(windingVAngle, 52);
    const i = pointAt(lineAAngle, 30);
    const label = pointAt(windingVAngle, 66);
    return `<g class="motor22-p${index}"><line x1="79" y1="78" x2="${v[0]}" y2="${v[1]}" /><circle cx="${v[0]}" cy="${v[1]}" r="3"/><line x1="79" y1="78" x2="${i[0]}" y2="${i[1]}" stroke-dasharray="3 3"/><circle cx="${i[0]}" cy="${i[1]}" r="2"/><text x="${label[0]}" y="${label[1] + 4}" text-anchor="middle">${line}<title>${winding}</title></text></g>`;
  }).join('');
  return `<svg class="motor22-phasors" viewBox="0 0 158 156" aria-hidden="true"><circle cx="79" cy="78" r="53" fill="none" class="motor22-grid"/><path d="M24 78H134M79 23V133" class="motor22-grid"/>${arrows}</svg>
  <div class="motor22-phase-copy"><div class="motor22-phase-legend">Solid: winding voltage<br>Dashed: line current<br>Scales differ. Angles use V<sub>AN</sub> as 0° (virtual neutral in delta).</div>
  <table><caption class="motor22-visually-hidden">Winding voltage and line current phase angles</caption><thead><tr><th>Winding</th><th>V angle</th><th>Line I angle</th></tr></thead><tbody>
  ${op.phases.map(({line, winding, windingVAngle, lineAAngle}) => `<tr><th scope="row">${winding}</th><td>${number(windingVAngle)}${windingVAngle == null ? '' : '°'}</td><td>${line}: ${number(lineAAngle)}${lineAAngle == null ? '' : '°'}</td></tr>`).join('')}
  </tbody></table></div>`;
}

export function mountMotorLab(host, {getWiring,getSettings,setSettings} = {}) {
  if (!host) throw new Error('Motor lab needs a host element.');
  host.innerHTML = `<section class="motor22" aria-label="Three-phase motor lab">
    <header class="motor22-header"><div><h2>Induction motor &amp; dynamometer</h2></div><span>Balanced steady state</span></header>
    <div class="motor22-body"><form class="motor22-form">
    <fieldset><legend>Supply and winding</legend><div class="motor22-fields">
      <label>Line voltage (V RMS)<input name="lineV" type="number" min="0" max="600" step="any" value="400" required></label>
      <label>Frequency (Hz)<input name="frequency" type="number" min="20" max="100" step="any" value="50" required></label>
      <label>Poles<select name="poles"><option>2</option><option selected>4</option><option>6</option><option>8</option></select></label>
      <label>Connection<select name="connection"><option value="wye">Wye (Y)</option><option value="delta">Delta (Δ)</option></select></label>
    </div></fieldset>
    <fieldset><legend>Dynamometer</legend><div class="motor22-fields">
      <label>Set operating point by<select name="mode"><option value="load">Brake torque</option><option value="slip">Rotor slip</option></select></label>
      <label><span data-operating-label>Brake torque (N·m)</span><input name="operating" type="number" min="0" max="5000" step="any" value="8" required></label>
    </div></fieldset>
    </form><div class="motor22-data">
    <p class="motor22-status" aria-live="polite"></p>
    <dl class="motor22-readouts"></dl>
    <figure><div class="motor22-chart-bar"><figcaption>Torque–speed curve</figcaption><button type="button" data-motor-csv>Save curve CSV</button></div><div class="motor22-plot"></div><p class="motor22-note" data-chart-note></p></figure>
    </div></div>
    <details><summary>Power and phase readings</summary><dl class="motor22-power"></dl><div class="motor22-phase"></div></details>
    <details><summary>Equivalent circuit and limits</summary><p>Per winding at 50 Hz: stator 2.2 Ω + j2.5 Ω; magnetizing branch j55 Ω; rotor referred to stator (1.7 Ω / slip) + j2.5 Ω. Reactance scales with frequency. Slip is the speed difference relative to synchronous speed: 0% at synchronous speed, 100% at standstill.</p><p>Input power = stator copper loss + air-gap power. Air-gap power = rotor copper loss + developed shaft power. The model excludes core loss, friction, saturation, starting transients, regeneration and phase imbalance. At zero brake torque the model reaches synchronous speed.</p><p>In delta, winding voltage equals line-to-line voltage. The model does not check nameplate ratings.</p><p>${getWiring ? 'This model requires matching phase connections (A–A, B–B and C–C).' : 'This standalone model does not use patchboard wiring.'} <a href="https://web.mit.edu/6.685/6.685/www/chapter8.pdf" target="_blank" rel="noopener noreferrer">MIT induction-machine course notes</a></p></details>
  </section>`;
  const find = (x) => host.querySelector(x);
  const form = find('form');
  const field = (name) => form.elements.namedItem(name);
  const saved = {load: String(MOTOR_RUN_DEFAULT.loadNm),slip: String(MOTOR_RUN_DEFAULT.slipPercent)};
  let mode = 'load', csvExperiment = null, applied = getSettings?.() ?? MOTOR_RUN_DEFAULT;
  function updateOperatingField(){
    find('[data-operating-label]').textContent = mode === 'load' ? 'Brake torque (N·m)' : 'Rotor slip (%)';
    field('operating').max = mode === 'load' ? '5000' : '100';
    field('operating').value = saved[mode];
  }
  function syncForm(next){
    applied=next;
    for(const key of ['lineV','frequency','poles','connection'])field(key).value=String(next[key]);
    saved.load=String(next.loadNm);saved.slip=String(next.slipPercent);
    mode=next.mode;field('mode').value=mode;updateOperatingField();
  }
  function formChanged(){
    const op=field('operating');
    if(field('mode').value!==mode){
      if(op.validity.valid)saved[mode]=op.value;
      mode=field('mode').value;
      updateOperatingField();
    }
    if(form.checkValidity()){
      saved[mode]=op.value;
      const next=parseMotorRun({version:1,lineV:field('lineV').valueAsNumber,frequency:field('frequency').valueAsNumber,
        poles:+field('poles').value,connection:field('connection').value,mode,loadNm:+saved.load,slipPercent:+saved.slip});
      if(Object.keys(next).some(k=>next[k]!==applied[k])){
        applied=next;
        setSettings?.(next);
      }
    }
    render();
  }
  const exportButton = find('[data-motor-csv]');
  exportButton.addEventListener('click', () => {
    if (!csvExperiment) return;
    const url = URL.createObjectURL(new Blob([motorCSV(csvExperiment.options, csvExperiment.mode)], {type: 'text/csv;charset=utf-8'}));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'galvani-motor-curve.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  const metrics = (items) => items.map(([label, value, unit, decimals]) => `<div><dt>${label}</dt><dd>${number(value, decimals)}${value != null && unit ? ` <small>${unit}</small>` : ''}</dd></div>`).join('');
  function render({refresh=false} = {}) {
    const next=getSettings?getSettings()??MOTOR_RUN_DEFAULT:applied;
    if(refresh||next!==applied)syncForm(next);
    const wiring = getWiring?.();
    if ((getWiring && !wiring?.ready) || !form.checkValidity()) {
      find('.motor22-status').textContent = getWiring && !wiring?.ready ? (wiring?.reason || 'Connect source A–A, B–B and C–C at the motor.') : 'Check the supply and dynamometer settings.';
      exportButton.disabled = true;
      csvExperiment = null;
      find('.motor22-readouts').innerHTML = '';
      find('.motor22-plot').innerHTML = '';
      find('.motor22-power').innerHTML = '';
      find('.motor22-phase').innerHTML = '';
      find('[data-chart-note]').textContent = '';
      return;
    }
    const {lineV,frequency,poles,connection,loadNm,slipPercent}=applied;
    const input = {lineV,frequency,poles,connection};
    const baseline = solveInductionMotor({...input, slip: 1});
    const opSet = mode === 'load' ? loadNm : slipPercent;
    csvExperiment = {mode, options: {...input, ...(mode === 'load' ? {loadNm: opSet} : {slip: opSet / 100})}};
    exportButton.disabled = false;
    const load = mode === 'load' ? solveDynamometer({...input, loadNm: opSet}) : null;
    const op = mode === 'slip' ? solveInductionMotor({...input, slip: opSet / 100}) : load.operating;
    find('.motor22-status').textContent =
      !input.lineV ? 'Supply voltage is 0 V. No driven operating point.' :
      load?.status === 'overload' ? 'Brake torque exceeds breakdown torque. Reduce the brake load.' :
      load?.status === 'breakdown-limit' ? 'Brake torque equals breakdown torque. The equilibrium is marginal.' :
      load && !load.canStart ? 'A running equilibrium exists, but the motor cannot start under this brake load.' :
      op?.slip === 1 ? 'Locked rotor. Developed shaft power is zero.' : '';
    find('.motor22-readouts').innerHTML = metrics([
      ['Rotor speed', op?.rpm, 'rpm', 0], ['Slip', op ? 100 * op.slip : null, '%', 2],
      ['Motor torque', op?.torqueNm, 'N·m', 2], ['Line current', op?.lineA, 'A RMS', 2],
      ['Input power', op?.realW, 'W', 1], ['Developed shaft power', op?.shaftW, 'W', 1],
    ]);
    find('.motor22-plot').innerHTML = curveHTML(input, input.lineV ? op : null, load?.loadNm);
    find('[data-chart-note]').textContent = `Starting torque: ${number(baseline.lockedRotorNm, 2)} N·m. Breakdown torque: ${number(baseline.breakdownNm, 2)} N·m.${load ? (load.loadNm > 1.12 * Math.max(1, baseline.breakdownNm) ? ' Brake load is above the chart range.' : ' Dashed line: brake torque.') : ''}`;
    find('.motor22-power').innerHTML = metrics([
      ['Voltage per winding', baseline.phaseV, 'V RMS', 2], ['Current per winding', op?.phaseA, 'A RMS', 2], ['Synchronous speed', baseline.syncRpm, 'rpm', 0],
      ['Apparent power', op?.apparentVA, 'VA', 1], ['Reactive power', op?.reactiveVar, 'var', 1], ['Power factor', op?.powerFactor, '', 3],
      ['Stator copper loss', op?.statorCopperW, 'W', 1], ['Rotor copper loss', op?.rotorCopperW, 'W', 1], ['Air-gap power', op?.airGapW, 'W', 1],
    ]);
    find('.motor22-phase').innerHTML = phaseHTML(op || {...baseline, phases: baseline.phases.map((p) => ({...p, lineAAngle: null}))});
  }
  // Keep normal keyboard and numeric editing, and avoid accidental form navigation.
  form.addEventListener('input', formChanged);
  form.addEventListener('submit', (event) => event.preventDefault());
  render({refresh:true});
  return {render, destroy() {host.replaceChildren();}};
}
