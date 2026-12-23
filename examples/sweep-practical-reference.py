"""Independent reference values for the Galvani 2.9 sweep practical.

No installed packages, simulator imports, or access to the network.
Run: python3 examples/sweep-practical-reference.py delta
Verify: python3 examples/sweep-practical-reference.py delta --check sweep.csv
"""
import argparse
import csv
import math
import sys


def numbers(value):
    # Compact reproducible decimal representation; a blank is not zero.
    return '' if value is None else format(value, '.12g') if isinstance(value, float) else value


def delta(step=2):
    branches = [12, 24, 48]
    for v in range(12, 25, step):
        ab, bc, ca = (v * v / r for r in branches)
        yield v, ab / 2 + ca, ab / 2 + bc, ab + bc + ca


def star():
    v, r, l = 24, 12, 24 / (2 * math.pi * 50)
    for f in (25, 50, 75):
        x = 2 * math.pi * f * l
        p, q = (v * v * a / (r * r + x * x) for a in (r, x))
        half_diff = q / (2 * math.sqrt(3))
        yield f, p / 2 + half_diff, p / 2 - half_diff, p


def scope(gap=False):
    r, c, amplitude = 1000, 1e-6, 5
    for f in (80, 160, 320):
        x = 2 * math.pi * f * r * c
        magnitude = amplitude / math.hypot(1, x)
        yield f, amplitude, None if gap else magnitude, None if gap else -math.degrees(math.atan(x))


def compare(filename, case, oracle):
    # Ignore unrelated extra traces (e.g. VM1) so learners can choose to add them.
    if case == 'delta':
        knob, unit = 'PS1.voltage', 'V'
        keys, trace_unit = ['WM1.P', 'WM2.P', 'sum-watts'], 'W'
    elif case == 'star':
        knob, unit = 'frequency', 'Hz'
        keys, trace_unit = ['WM1.P', 'WM2.P', 'sum-watts'], 'W'
    else:
        knob, unit = 'frequency', 'Hz'
        keys, trace_unit = ['OSC1.A', 'OSC1.B'], 'V'
    expected_columns = {'sample_index', 'parameter_key', 'parameter_unit', 'parameter_value_si',
                        'trace_key', 'trace_unit', 'value_si', 'status', 'reason'}
    with open(filename, newline='', encoding='utf-8-sig') as stream:
        reader = csv.DictReader(stream)
        if not expected_columns.issubset(reader.fieldnames or []):
            raise ValueError('Use the CSV exported by Galvani 2.9 Parameter sweep.')
        rows = [row for row in reader if row['trace_key'] in keys]
    indexed = {}
    for row in rows:
        k = (int(row['sample_index']), row['trace_key'])
        if k in indexed:
            raise ValueError(f'Duplicate observation: {k}')
        indexed[k] = row
    found = sorted(set(i for i, key in indexed))
    if case == 'delta' and len(found) == 13:
        # Both the short teaching sweep and the finer worked archive use the
        # same endpoints. Still verify every X value; count alone is not enough.
        oracle = list(delta(step=1))
    n = len(oracle)
    if len(found) != n or not found or found[0] not in (0, 1) or found != list(range(found[0], found[0] + n)):
        raise ValueError(f'Expected {n} consecutive samples for {case}; found {found}')
    for i, expected in zip(found, oracle):
        for key, val in zip(keys, expected[1:]):
            r = indexed.get((i, key))
            if r is None:
                raise ValueError(f'Sample {i} is missing the {key} row.')
            if (r['parameter_key'], r['parameter_unit'], r['trace_unit']) != (knob, unit, trace_unit):
                raise ValueError(f'Sample {i} {key} has the wrong parameter or units.')
            if not math.isclose(float(r['parameter_value_si']), expected[0], rel_tol=1e-10, abs_tol=1e-10):
                raise ValueError(f'Sample {i} {key} has the wrong X value: {r["parameter_value_si"]}.')
            if val is None:
                if r['value_si'].strip() or r['status'] == 'ok' or not r['reason'].strip():
                    raise ValueError(f'Sample {i} {key} should be blank with a reason, not {r["value_si"]!r}.')
            elif r['status'] != 'ok' or not math.isclose(float(r['value_si']), val, rel_tol=1e-7, abs_tol=1e-7):
                raise ValueError(f'Sample {i} {key}: got {r["value_si"]!r}, expected {val:.9g} {trace_unit} with status ok.')
    print(f'{case}: verified {n} samples across {len(keys)} traces; SI units, values and missing status agree.')


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('case', choices=['delta', 'star', 'scope', 'scope-gap'])
    ap.add_argument('--check', metavar='SWEEP_CSV', help='compare against a Galvani 2.9 Parameter sweep CSV')
    args = ap.parse_args()
    case = args.case
    if case == 'delta':
        hdr, rows = ['line_to_line_V_RMS', 'WM1_W', 'WM2_W', 'sum_W'], delta()
    elif case == 'star':
        hdr, rows = ['frequency_Hz', 'WM1_W', 'WM2_W', 'sum_W'], star()
    else:
        hdr, rows = ['frequency_Hz', 'OSC1_A_V_RMS', 'OSC1_B_V_RMS', 'OSC1_B_relative_deg'], scope(case == 'scope-gap')
    if args.check:
        try:
            compare(args.check, case, list(rows))
        except (KeyError, ValueError, OSError) as error:
            ap.exit(1, f'Not verified: {error}\n')
    else:
        out = csv.writer(sys.stdout, lineterminator='\n')
        out.writerow(hdr)
        out.writerows([numbers(v) for v in row] for row in rows)


if __name__ == '__main__':
    main()
