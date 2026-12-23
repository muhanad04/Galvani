"""Independent verification of the 24 V idealized relay-coil reference fixture.

   python tests/relay-ngspice.py --ngspice ngspice

This is an external SPICE check, not a Galvani dependency. It does not call or
copy the Galvani model or estimate electromechanical relay drop-out.
"""
import argparse, json, math, subprocess, tempfile
from pathlib import Path

def run(binary, vf, on_ms=None):
    delay=8 if on_ms is None else on_ms
    gate=f"PULSE(1 0 {delay:g}m 1n 1n 50m 80m)" if on_ms is None else f"PULSE(0 1 1u 1n 1n {on_ms:g}m 80m)"
    fixture=f"""Independent 24 V series RL coil with piecewise linear clamp
.param VS=24 RLOAD=240 LLOAD=0.24 VC={vf:.12g} RC=0.001
VDC VCC 0 {{VS}}
RCOIL VCC TOP {{RLOAD}}
LCOIL TOP SW {{LLOAD}}
VGATE CTRL 0 {gate}
S1 SW 0 CTRL 0 SWITCH
.MODEL SWITCH SW (RON=0.001 ROFF=1e12 VT=0.5 VH=0.1)
BCLAMP SW VCC I=MAX((V(SW,VCC)-VC)/RC,0)
.tran 2u {delay+11:.8g}m 0 2u
.control
run
set wr_singlescale
set wr_vecnames
wrdata trace.txt i(lcoil) v(sw) v(vcc,sw) v(ctrl)
quit
.endc
.end
"""
    with tempfile.TemporaryDirectory(prefix="galvani-ngspice-") as dirname:
        work=Path(dirname)
        (work/'scope.cir').write_text(fixture)
        subprocess.run([binary,'-b','scope.cir'],cwd=work,check=True,capture_output=True,text=True)
        p=(work/'trace.txt').read_text().splitlines()
    rows=[tuple(float(cell) for cell in line.split()) for line in p[1:] if line.strip()]
    k=next(k for k in range(1,len(rows)) if rows[k-1][4]>.5 and rows[k][4]<=.5)
    t0,i0=rows[k][:2]
    active=rows[k:]
    peak=max(r[2] for r in active)
    def cross(i_limit):
        b=next(j for j in range(1,len(active)) if active[j][1]<=i_limit)
        t1, i1=active[b-1][:2]
        t2, i2=active[b][:2]
        crossing=(t1+(t2-t1)*(i_limit-i1)/(i2-i1)-t0)*1000
        analytic=math.log((i0+vf/240)/(i_limit+vf/240))
        assert abs(crossing-analytic)<.002,(crossing,analytic)
        return crossing
    ideal_i0=.1 if on_ms is None else .1*(1-math.exp(-on_ms))
    assert abs(peak-(24+vf))<.001 and abs(i0-ideal_i0)<2e-6
    return {'clamp_V':vf,'opening_current_A':i0,'peak_switch_to_ground_V':peak,
            'negative_coil_V':min(r[3] for r in active),'remaining_10pct_ms':cross(i0*.1),
            'remaining_20mA_ms':cross(.02) if i0>.02 else None,
            'remaining_1uA_ms':cross(.000001)}

if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--ngspice', default='ngspice')
    p.add_argument('--energized-ms', type=float, help='Supply a finite hold time; otherwise start at the DC operating point.')
    args=p.parse_args()
    if args.energized_ms is not None and not 0<args.energized_ms<=40: p.error('Use an on-time from 0 to 40 ms')
    print(json.dumps([run(args.ngspice,v,args.energized_ms) for v in (.7,24)],indent=2))
