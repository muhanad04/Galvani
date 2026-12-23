"""Offline released-HTML metrology proof, with optional independent ngspice comparator.
python tests/physics26-browser.py HTML --chrome /path/to/chrome --ngspice /path/to/ngspice --proof OUT
"""
import argparse
from bisect import bisect_left
import csv
import hashlib
import json
import math
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright, expect
from support import accept_dialogs

parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('html',type=Path)
parser.add_argument('--chrome')
parser.add_argument('--ngspice')
parser.add_argument('--proof',type=Path)
args=parser.parse_args()
html=args.html.resolve()
digest=hashlib.sha256(html.read_bytes()).hexdigest()
out={'htmlSha256':digest,'captures':[]}
proof=args.proof.resolve() if args.proof else None
if proof:
    proof.mkdir(parents=True,exist_ok=True)

alpha=100
omega=math.sqrt(1/(.01*1e-6)-alpha**2)
def exact(t):
    return 10*(1-math.exp(-alpha*t)*(math.cos(omega*t)+alpha/omega*math.sin(omega*t)))

def bench_file(name,voltage,mode,kind):
    return {'format':'project-galvani-board','version':2,'board':{
        'name':name,'mode':mode,'frequency':60,'power':False,
        'components':[{'id':'V1','type':kind,'x':80,'y':140,'rotation':0,'params':voltage},
                      {'id':'VM1','type':'voltmeter','x':360,'y':140,'rotation':0,'params':{}}],
        'wires':[{'id':'W1','from':{'id':'VM1','pin':'p'},'to':{'id':'VM1','pin':'n'}}]}}

def spice_reference(d):
    (d/'reference.cir').write_text('''Independent RLC step check
V1 source 0 PULSE(0 10 0 1n 1n 200m 400m)
R1 source n1 2
L1 n1 output .01
C1 output 0 1e-6
.options method=trap reltol=1e-8 vntol=1e-9 abstol=1e-12
.tran .25u 60.001m 0 .25u
.control
run
set wr_singlescale
set wr_vecnames
wrdata trace.txt v(output)
quit
.endc
.end
''')
    r=subprocess.run([str(Path(args.ngspice).resolve()),'-b','reference.cir'],cwd=d,
        check=True,capture_output=True,text=True,timeout=80)
    rows=[tuple(map(float,x.split())) for x in (d/'trace.txt').read_text().splitlines()[1:]]
    if not rows or rows[-1][0]<.06:raise ValueError('Independent reference ends early: '+r.stderr)
    times=[x[0] for x in rows]
    def val(t):
        k=bisect_left(times,t)
        if k==0:return rows[0][1]
        a,b=rows[k-1],rows[k]
        return a[1]+(b[1]-a[1])*(t-a[0])/(b[0]-a[0])
    return val

with TemporaryDirectory(prefix='galvani-physics26-') as temp:
    sandbox=Path(temp)
    ref=spice_reference(sandbox) if args.ngspice else None
    with sync_playwright() as p:
        exe={'executable_path':args.chrome} if args.chrome else {}
        with p.chromium.launch(**exe,args=['--no-sandbox']) as browser:
            ctx=browser.new_context(offline=True,accept_downloads=True,
                                viewport={'width':1440,'height':1020},reduced_motion='reduce')
            page=ctx.new_page()
            page.set_default_timeout(60000)
            errors=[]
            web=[]
            page.on('pageerror',lambda e:errors.append(str(e)))
            page.on('request',lambda r:web.append(r.url) if r.url.startswith(('http:', 'https:')) else None)
            accept_dialogs(page)
            page.goto(html.as_uri(),wait_until='domcontentloaded')
            page.locator('.gb-jack').first.wait_for()
            page.evaluate('document.fonts.ready')
            page.select_option('#exercise-select','step23-rlc')
            handle=page.locator('[data-component-id="R1"] .gb-handle')
            handle.click()
            ohms=page.locator('#inspector').get_by_label('Resistance',exact=True)
            ohms.fill('2')
            ohms.press('Enter')
            page.locator('#power-toggle').click()
            page.locator('#g23-board-step').click()
            control=lambda name:page.locator(f'[data-step={name}]')
            control('suggest').click()
            assert control('duration').input_value()=='60'
            for window in [60,12,6]:
                control('duration').fill(str(window))
                control('run').click()
                expect(control('state')).to_have_text('401 samples')
                expect(control('status')).to_be_empty()
                with page.expect_download() as export:
                    control('csv').click()
                target=(proof or sandbox)/f'RLC-{window}-ms.csv'
                export.value.save_as(target)
                with target.open() as file:
                    rows=list(csv.DictReader(file))
                times=[float(row['time_s']) for row in rows]
                volts=[float(row['scope_B_V']) for row in rows]
                assert len(rows)==401 and all(b>a for a,b in zip(times,times[1:]))
                expected=[exact(t) for t in times]
                error=max(abs(y-x) for x,y in zip(expected,volts))
                assert error<.10,(window,error)
                index=min(range(len(times)),key=lambda i:abs(times[i]-.006))
                assert abs(times[index]-.006)<1e-13
                control('cursor').fill(str(index),timeout=30000)
                entry={'windowMs':window,'t6msV':volts[index],'analyticMaxErrorV':error,'ui':control('b').inner_text()}
                if ref:
                    refv=[ref(t) for t in times]
                    entry['ngspiceMaxErrorV']=max(abs(x-y) for x,y in zip(refv,volts))
                    entry['ngspiceVsAnalyticMaxErrorV']=max(abs(x-y) for x,y in zip(refv,expected))
                    assert entry['ngspiceMaxErrorV']<.10 and entry['ngspiceVsAnalyticMaxErrorV']<.001,entry
                out['captures'].append(entry)
                if proof and window in (6,60):page.screenshot(path=proof/f'26-RLC-{window}-ms.png',animations='disabled')
            assert max(c['t6msV'] for c in out['captures'])-min(c['t6msV'] for c in out['captures'])<.05
            page.keyboard.press('Escape')
            handle.click();ohms.fill('.00001');ohms.press('Enter')
            page.locator('#g23-board-step').click()
            control('duration').fill('60000')
            control('run').click()
            expect(control('status')).to_contain_text('accuracy budget')
            expect(control('csv')).to_be_disabled()
            page.keyboard.press('Escape')
            for mode,kind,value in [('dc','dc-source',{'voltage':12}),('ac','ac-source',{'rms':5,'phase':17})]:
                f=sandbox/(mode+'.json')
                name='Isolated shorted meter: '+mode
                f.write_text(json.dumps(bench_file(name,value,mode,kind)))
                page.locator('#project-file').set_input_files(f)
                expect(page.locator('#project-name')).to_have_value(name)
                page.locator('#power-toggle').click()
                expect(page.locator('#instruments .gp-digits').first).to_have_text('0')
                assert 'No energized path' not in page.locator('#instruments').inner_text()
                assert '∠' not in page.locator('#instruments').inner_text()
                if proof and mode=='ac':page.screenshot(path=proof/'26-shorted-probe.png',animations='disabled')
            assert not errors and not web,(errors,web)
    if proof:(proof/'physics26-results.json').write_text(json.dumps(out,indent=2)+'\n')
print(json.dumps(out,indent=2))
