"""Compare the transformer with ngspice, using controlled sources for the ideal part.

    python tests/transformer-ngspice.py --ngspice PATH

Galvani's own solver runs through Node on the same circuits. ngspice sees only the
netlists below: an ideal N1:N2 pair (E and F sources) behind R1, Ll1, Rc, Lm, R2 and Ll2.
"""
import argparse, json, subprocess, tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
UNIT = dict(ratio=2, r1=4, r2=1, leak1=.012, leak2=.003, magnetizing=3, core=4800)
STEP = dict(ratio=1 / 1.73, r1=.8, r2=2.5, leak1=.002, leak2=.006, magnetizing=.9, core=900)
CASES = [
    ('open circuit', UNIT, 240, 50, ['Rload x 0 1e9']),
    ('60 ohm load', UNIT, 240, 50, ['Rload x 0 60']),
    ('inductive load at 60 Hz', UNIT, 240, 60, ['Rload x m 30', 'Lload m 0 0.12']),
    ('capacitive load', UNIT, 240, 50, ['Rload x m 30', 'Cload m 0 60u']),
    ('short circuit', UNIT, 15, 50, ['Rload x 0 1e-3']),
    ('step-up, 400 Hz', STEP, 48, 400, ['Rload x 0 100']),
]
JS = """
import {solveAC} from './app/physics/linear.mjs';
const out=JSON.parse(process.argv[1]).map(([,t,v,f,load])=>{
  const unit={u:1e-6},num=s=>{const m=/^([\\d.e+-]+)([a-z]?)$/.exec(s);return Number(m[1])*(unit[m[2]]??1)};
  const node=n=>n==='0'?'0':n;
  const parts=[{id:'V',kind:'V',a:'p',b:'0',value:0,acMag:v},{id:'T',kind:'T',a:'p',b:'0',c:'x',d:'0',...t},
    ...load.map(l=>{const [id,a,b,val]=l.split(' ');return {id,kind:id[0],a:node(a),b:node(b),value:num(val)}})];
  const s=solveAC({parts},f);return [s.nodes.x,s.branches.T,s.branches['T:2']].flatMap(z=>[z.re,z.im]);
});console.log(JSON.stringify(out));"""


def spice(binary, t, v, f, load):
    deck = f"""* Galvani transformer reference
Vin p 0 AC {v}
Vi1 p p1 0
R1 p1 p2 {t['r1']}
Ll1 p2 e {t['leak1']}
Rc e 0 {t['core']}
Lm e 0 {t['magnetizing']}
Eideal s0 0 e 0 {1 / t['ratio']!r}
Fideal e 0 Vi2 {-1 / t['ratio']!r}
Vi2 s1 s0 0
R2 s2 s1 {t['r2']}
Ll2 x s2 {t['leak2']}
{chr(10).join(load)}
.control
set numdgt=12
set wr_singlescale
ac lin 1 {f} {f}
wrdata out.txt v(x) i(Vi1) i(Vi2)
quit
.endc
.end
"""
    with tempfile.TemporaryDirectory(prefix='galvani-ngspice-') as d:
        (Path(d) / 'deck.cir').write_text(deck)
        subprocess.run([binary, '-b', 'deck.cir'], cwd=d, check=True, capture_output=True, timeout=30)
        return [float(x) for x in (Path(d) / 'out.txt').read_text().split()][1:7]


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument('--ngspice', default='ngspice')
    a = p.parse_args()
    ours = json.loads(subprocess.check_output(['node', '--input-type=module', '-e', JS, json.dumps(CASES)], cwd=ROOT))
    worst = 0
    for (name, t, v, f, load), g in zip(CASES, ours):
        s = spice(a.ngspice, t, v, f, load)
        # Compare each phasor by its own size; an open secondary carries ~nA by design.
        for label, k in (('V2', 0), ('I1', 2), ('I2', 4)):
            x, y = complex(*g[k:k + 2]), complex(*s[k:k + 2])
            err = abs(x - y) / max(abs(y), 1e-6)
            worst = max(worst, err)
            print(f'{name:26} {label}  Galvani {abs(x):.6g}   ngspice {abs(y):.6g}   relative error {err:.1e}')
            assert err < 1e-6, (name, label, x, y)
    print(f'All {len(CASES)} circuits agree. Largest relative error {worst:.1e}.')
