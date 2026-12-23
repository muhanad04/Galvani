"""Independent optional ngspice cross-check for Galvani 2.3 linear step benches.

This script runs independent circuit decks, not the application's math or export.
The reference source rises in 1 ns, unlike Galvani's ideal instantaneous step.
Run: python3 tests/step-ngspice.py --ngspice /path/to/ngspice
"""
from argparse import ArgumentParser
from bisect import bisect_left
import json
from math import exp, sqrt, sin, cos
from pathlib import Path
from subprocess import run
from tempfile import TemporaryDirectory

def rc(t):
    return 10*(1-exp(-t/.001))

def rlc(t):
    alpha=40/(2*.01)
    damped=sqrt(1/(.01*1e-6)-alpha**2)
    return 10*(1-exp(-alpha*t)*(cos(damped*t)+alpha/damped*sin(damped*t)))

def ngspice(binary,elements,t,end,ref):
    deck='''Galvani linear step verification
V1 input 0 PULSE(0 10 0 1n 1n 20m 40m)
'''+elements+f'''
.tran 0.2u {end:.12g} 0 0.2u
.control
run
set wr_singlescale
set wr_vecnames
wrdata trace.txt v(output)
quit
.endc
.end
'''
    with TemporaryDirectory(prefix='galvani23-ngspice-') as d:
        root=Path(d)
        (root/'step.cir').write_text(deck)
        run([binary,'-b','step.cir'],cwd=root,check=True,capture_output=True,text=True)
        rows=[tuple(map(float,x.split())) for x in (root/'trace.txt').read_text().splitlines()[1:]]
    out=[]
    times=[x[0] for x in rows]
    for target in t:
        i=bisect_left(times,target)
        t0,v0=rows[i-1]
        t1,v1=rows[i]
        value=v0+(v1-v0)*(target-t0)/(t1-t0)
        expected=ref(target)
        assert abs(value-expected)<.0002,(target,value,expected)
        out.append(dict(time_s=target,reference_v=expected,ngspice_v=value,abs_error_v=abs(value-expected)))
    return out

if __name__=='__main__':
    p=ArgumentParser(description=__doc__)
    p.add_argument('--ngspice',default='ngspice')
    a=p.parse_args()
    result={
        'rc_1k_1u':ngspice(a.ngspice,'R1 input output 1k\nC1 output 0 1u',[.001,.005],.0051,rc),
        'rl_1k_1h':ngspice(a.ngspice,'L1 input output 1\nR1 output 0 1k',[.001,.005],.0051,rc),
        'rlc_40_10m_1u':ngspice(a.ngspice,'R1 input n1 40\nL1 n1 output 10m\nC1 output 0 1u',[.0001,.00032,.001],.0011,rlc),
    }
    print(json.dumps(result,indent=2))
