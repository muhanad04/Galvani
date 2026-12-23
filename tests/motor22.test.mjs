import {test} from 'node:test';
import assert from 'node:assert/strict';
import {MOTOR_PRESET, motorCSV, solveInductionMotor, solveDynamometer, torqueCurve} from '../app/motor22.mjs';

const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} ≠ ${b}`);
const h = (deg) => ((deg + 180 + 360) % 360) - 180;

test('T-equivalent bench values match independently expanded scalar Thevenin equations', () => {
  const {statorR: R1, rotorR: R2, statorX50: X1, rotorX50: X2, magnetizingX50: Xm} = MOTOR_PRESET;
  const VLL = 400, phiV = VLL / Math.sqrt(3), omegaSync = 50 * Math.PI;
  const denom = R1 ** 2 + (X1 + Xm) ** 2;
  const vTh2 = phiV ** 2 * Xm ** 2 / denom;
  const rTh = R1 * Xm ** 2 / denom;
  const xTh = Xm * (R1 ** 2 + X1 * (X1 + Xm)) / denom;
  const t = (s) => 3 * vTh2 * (R2 / s) / (omegaSync * ((rTh + R2 / s) ** 2 + (xTh + X2) ** 2));
  for (const slip of [.0001, .04, .3, .7, 1]) {
    const m = solveInductionMotor({slip});
    near(m.torqueNm, t(slip));
    near(m.breakdownSlip, R2 / Math.hypot(rTh, xTh + X2));
    near(m.breakdownNm, t(m.breakdownSlip));
    near(m.lockedRotorNm, t(1));
    near(m.airGapW, m.rotorCopperW + m.shaftW);
    near(m.realW, m.statorCopperW + m.airGapW);
    near(m.apparentVA ** 2, m.realW ** 2 + m.reactiveVar ** 2);
    near(m.shaftW, m.torqueNm * m.rpm * 2 * Math.PI / 60);
  }
  near(solveInductionMotor({slip: .04}).torqueNm, 19.717528623154557);
});

test('delta/wye RMS quantities and ABC phase relationships are consistent', () => {
  const y = solveInductionMotor({slip: .04});
  const d = solveInductionMotor({connection: 'delta', slip: .04});
  near(y.phaseV * Math.sqrt(3), 400);
  near(y.phaseA, y.lineA);
  near(d.phaseV, 400);
  near(d.phaseA * Math.sqrt(3), d.lineA);
  near(d.lineA / y.lineA, 3);
  near(d.torqueNm / y.torqueNm, 3);
  near(d.phases[0].windingVAngle - y.phases[0].windingVAngle, 30);
  near(d.phases[0].lineAAngle, y.phases[0].lineAAngle);
  for (const p of [d.phases, y.phases]) {
    near(h(p[1].lineAAngle - p[0].lineAAngle), -120);
    near(h(p[2].lineAAngle - p[0].lineAAngle), 120);
    near(p.reduce((sum, p) => sum + p.linePhasor[0], 0), 0);
    near(p.reduce((sum, p) => sum + p.linePhasor[1], 0), 0);
  }
});

test('synchronous, zero supply and locked-rotor points do not invent output', () => {
  const noSlip = solveInductionMotor({slip: 0, frequency: 60, poles: 6});
  near(noSlip.rpm, 1200);
  for (const property of ['airGapW', 'shaftW', 'torqueNm', 'rotorCopperW']) near(noSlip[property], 0);
  assert.ok(noSlip.lineA > 0);
  const off = solveInductionMotor({lineV: 0});
  assert.equal(off.powerFactor, null);
  assert.equal(off.phases[0].lineAAngle, null);
  near(off.lineA, 0);
  const lock = solveInductionMotor({slip: 1});
  near(lock.rpm, 0);
  near(lock.shaftW, 0);
  near(lock.airGapW, lock.rotorCopperW);
  assert.ok(lock.torqueNm > 0);
});

test('constant brake load resolves on stable branch and reports non-self-start, breakdown and overload distinctly', () => {
  const m = solveInductionMotor();
  const normal = solveDynamometer({loadNm: 8});
  assert.equal(normal.status, 'running');
  assert.equal(normal.canStart, true);
  assert.ok(normal.operating.slip > 0 && normal.operating.slip < m.breakdownSlip);
  near(normal.operating.torqueNm, 8);
  const startLimited = solveDynamometer({loadNm: (m.breakdownNm + m.lockedRotorNm) / 2});
  assert.equal(startLimited.status, 'running');
  assert.equal(startLimited.canStart, false);
  const atPeak = solveDynamometer({loadNm: m.breakdownNm});
  assert.equal(atPeak.status, 'breakdown-limit');
  near(atPeak.operating.slip, m.breakdownSlip);
  const overload = solveDynamometer({loadNm: m.breakdownNm + 1});
  assert.equal(overload.operating, null);
  assert.equal(overload.status, 'overload');
  assert.equal(solveDynamometer({lineV: 0}).status, 'deenergized');
  near(solveDynamometer({loadNm: 0}).operating.slip, 0);
});

test('curve includes peak and both endpoints, rejecting unsupported parameters', () => {
  const curve = torqueCurve();
  assert.ok(curve.every((point, i) => !i || point.rpm > curve[i-1].rpm));
  const reference = solveInductionMotor();
  near(Math.max(...curve.map((p) => p.torqueNm)), reference.breakdownNm);
  near(curve[0].torqueNm, reference.lockedRotorNm);
  near(curve.at(-1).torqueNm, 0);
  near(curve.at(-1).rpm, reference.syncRpm);
  for (const parameters of [{frequency: 0}, {slip: -.1}, {slip: 1.01}, {poles: 3}, {lineV: Infinity}, {connection: 'open'}, {parameters:{rotorR: 0}}]) {
    assert.throws(() => solveInductionMotor(parameters), RangeError);
  }
  assert.throws(() => torqueCurve({}, 5.5), RangeError);
  assert.throws(() => solveDynamometer({loadNm: -1}), RangeError);
});

test('CSV retains exact settings and operating point and never invents operating data during overload', () => {
  const setup = {frequency: 60, lineV: 350, poles: 6, connection: 'delta', loadNm: 8.123456789};
  const csv = motorCSV(setup);
  const [headers, ...rows] = csv.trimEnd().split('\r\n').map(row => row.split(','));
  assert.ok(rows.every(row => row.length === headers.length));
  const fromRow = (row) => Object.fromEntries(headers.map((k,i) => [k,row[i]]));
  const first = fromRow(rows[0]), operating = fromRow(rows.at(-1));
  assert.equal(first.row_type, 'curve');
  assert.equal(first.speed_rpm, '0');
  assert.equal(first.slip_fraction, '1');
  assert.equal(first.line_current_a_rms, '');
  assert.equal(operating.row_type, 'operating');
  assert.equal(operating.connection, 'delta');
  assert.equal(+operating.frequency_hz, 60);
  assert.equal(+operating.poles, 6);
  assert.equal(+operating.line_voltage_v_rms, 350);
  assert.equal(+operating.brake_torque_nm, setup.loadNm);
  near(+operating.speed_rpm, solveDynamometer(setup).operating.rpm);
  near(+operating.stator_x_ohm, MOTOR_PRESET.statorX50 * 1.2);
  const overload = motorCSV({...setup, loadNm: 5000});
  assert.ok(overload.includes(',overload,'));
  assert.ok(!overload.includes('operating,'));
  assert.ok(motorCSV({slip: 0.068}, 'slip').includes(',0.068,'));
});
