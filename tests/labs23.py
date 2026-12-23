"""Detached Galvani 2.3 browser acceptance and benchmark screenshots.

Example: CHROME_BIN=/path/to/chromium python3 tests/labs23.py
         delivery/Open_Galvani_2.3.html --screenshots /tmp/galvani23-proof
"""
import argparse
import csv
import hashlib
import io
import json
import math
import os
from pathlib import Path
import re
import shutil
import tempfile
import traceback
from playwright.sync_api import sync_playwright, expect
from support import accept_dialogs, open_tool

parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('html',nargs='?',default='Open_Galvani.html')
parser.add_argument('--chrome',default=os.environ.get('CHROME_BIN'))
parser.add_argument('--screenshots',type=Path)
args=parser.parse_args()
source=Path(args.html).resolve()
print('Testing',source.name,hashlib.sha256(source.read_bytes()).hexdigest())
proof=args.screenshots
if proof:proof.mkdir(parents=True,exist_ok=True)
passed=[]
errors=[]
requests=[]

def check(name,success,extra=''):
    passed.append(bool(success))
    print(('PASS' if success else 'FAIL')+': '+name+(' | '+str(extra) if extra else ''),flush=True)

def section(fn,*p):
    try:fn(*p)
    except Exception as e:
        traceback.print_exc(limit=3)
        check(fn.__name__,False,str(e).splitlines()[0])

def make_page(browser,html,width=1440,height=1000):
    mobile=width<400
    context=browser.new_context(viewport={'width':width,'height':height},is_mobile=mobile,
                                has_touch=mobile,reduced_motion='reduce',accept_downloads=True,offline=True)
    pg=context.new_page()
    pg.set_default_timeout(7000)
    pg.on('pageerror',lambda e:errors.append(str(e)))
    pg.on('console',lambda e:errors.append(e.text) if e.type=='error' else None)
    pg.on('request',lambda r:requests.append(r.url) if r.url.startswith(('http:','https:')) else None)
    accept_dialogs(pg)
    pg.goto(html.as_uri())
    pg.locator('.gb-jack').first.wait_for()
    pg.evaluate('document.fonts.ready')
    return pg

def shot(pg,label):
    if proof:pg.screenshot(path=str(proof/(label+'.png')),animations='disabled')

def menu(pg,label):
    open_tool(pg,label)

def part(id,kind,x,y,**params):
    return {'id':id,'type':kind,'x':x,'y':y,'rotation':0,'params':params}

def lead(id,a,b):
    sa,ap=a.split('.')
    sb,bp=b.split('.')
    return dict(id=id,**{'from':dict(id=sa,pin=ap),'to':dict(id=sb,pin=bp)})

def input_board(pg,d,kind='rc',broken=False):
    parts=[part('V1','dc-source',60,120,voltage=10),part('OSC1','scope',440,350),part('GND1','ground',180,360)]
    wires=[('V1.n','GND1.g'),('OSC1.a+','V1.p'),('OSC1.a-','GND1.g'),
           ('OSC1.b-','GND1.g')]
    if kind=='rc':
        parts += [part('R1','resistor',310,120,resistance=1000),part('C1','capacitor',660,120,capacitance=1e-6)]
        wires += [('V1.p','R1.a'),('R1.b','C1.a'),('C1.b','GND1.g'),('OSC1.b+','C1.a')]
    if kind=='rl':
        parts += [part('L1','inductor',310,120,inductance=1),part('R1','resistor',660,120,resistance=1000)]
        wires += [('V1.p','L1.a'),('L1.b','R1.a'),('R1.b','GND1.g'),('OSC1.b+','R1.a')]
    if kind=='rlc':
        parts += [part('R1','resistor',285,120,resistance=40),part('L1','inductor',540,120,inductance=.01),
                  part('C1','capacitor',770,120,capacitance=1e-6)]
        wires += [('V1.p','R1.a'),('R1.b','L1.a'),('L1.b','C1.a'),('C1.b','GND1.g'),
                  ('OSC1.b+','C1.a')]
    if broken:wires=[('V1.p','V1.n')]+wires
    data={'format':'project-galvani-board','version':2,'board':{'name':'QA bench · '+kind.upper(),'mode':'dc',
        'frequency':50,'power':False,'components':parts,'wires':[lead(f'W{i+1}',*ends) for i,ends in enumerate(wires)]}}
    dest=d/f'{kind}.json'
    dest.write_text(json.dumps(data))
    pg.set_input_files('#project-file',str(dest))
    expect(pg.locator('#project-name')).to_have_value(data['board']['name'])

def power(pg):
    pg.locator('#power-toggle').click()

def change_preset(pg,name):
    pg.select_option('#exercise-select',name)

def csv_sample(pg,d,button):
    with pg.expect_download() as e:button.click()
    f=d/'capture.csv'
    e.value.save_as(f)
    rows=list(csv.reader(io.StringIO(f.read_text())))
    i=next(i for i,row in enumerate(rows) if row and re.search('time',row[0],re.I))
    return rows[i],[[float(n) if n.strip() else None for n in row[:3]] for row in rows[i+1:] if len(row)>=3]

def scope(pg):
    menu(pg,'Step response')
    dialog=pg.locator('#g23-step-dialog')
    expect(dialog).to_be_visible()
    return dialog

def download_capture(pg,scope_host,d):
    return csv_sample(pg,d,scope_host.locator('[data-step=csv]'))

def near(rows,time):
    x=next(k for k,v in enumerate(rows) if v[0]>=time)
    if x==0:return rows[0][1:]
    t0,*v0=rows[x-1];t1,*v1=rows[x]
    if t0==t1:return v1
    return [a+(b-a)*(time-t0)/(t1-t0) for a,b in zip(v0,v1)]

def rlc_reference(t):
    a=40/(2*.01)
    w=math.sqrt(1/(.01*1e-6)-a*a)
    return 10*(1-math.exp(-a*t)*(math.cos(w*t)+a/w*math.sin(w*t)))

def step_tests(pg,work):
    release=json.loads((Path(__file__).resolve().parents[1]/'package.json').read_text(encoding='utf-8'))['version'].rsplit('.',1)[0]
    check('The detached, offline file shows the release version',pg.locator('.gs-version').inner_text().strip()==release)
    change_preset(pg,'step23-rc')
    shot(pg,'Galvani-2.3-Workbench')
    dlg=scope(pg)
    run=dlg.locator('[data-step=run]')
    if run.is_enabled():run.click()
    csv_button=dlg.locator('[data-step=csv]')
    check('Power off cannot produce an export',not csv_button.is_visible() or csv_button.is_disabled())
    pg.keyboard.press('Escape')
    expect(dlg).not_to_be_visible()
    power(pg)
    pg.locator('#g23-board-step').click()
    expect(dlg).to_be_visible()
    check('Scope opens directly from the patchboard',dlg.evaluate('e=>e.open'))
    if run.is_enabled():run.click()
    shot(pg,'Galvani-2.3-Step-Scope')
    pg.keyboard.press('Escape')
    expect(dlg).not_to_be_visible()
    check('Escape returns focus to patchboard step control',
          pg.locator('#g23-board-step').evaluate('e=>e===document.activeElement'))
    for kind in ('rc','rl','rlc'):
        input_board(pg,work,kind)
        power(pg)
        dlg=scope(pg)
        run=dlg.locator('[data-step=run]')
        duration=dlg.locator('[data-step=duration]')
        duration.fill('2' if kind=='rlc' else '5')
        run.click()
        cols,rows=download_capture(pg,dlg,work)
        t=0.00032 if kind=='rlc' else 0.001
        ref=rlc_reference(t) if kind=='rlc' else 10*(1-math.exp(-1))
        a,b=near(rows,t)
        check(f'{kind.upper()} independent board import yields real differential scope samples',
              len(rows)>300 and math.isclose(a,10,abs_tol=.002) and math.isclose(b,ref,abs_tol=.07),
              {'samples':len(rows),'probe_A_V':a,'probe_B_V':b,'bench_reference_V':ref})
        check(f'{kind.upper()} CSV time samples finite, increasing, start at t=0',
              rows[0][0]==0 and all(math.isfinite(x) for row in rows for x in row if x is not None)
              and all(v[0]>u[0] for u,v in zip(rows,rows[1:])),cols)
        if kind=='rlc':
            cursor=dlg.locator('[data-step=cursor]')
            expect(cursor).to_be_enabled()
            cursor.focus();cursor.press('ArrowRight')
            check('Sample cursor reads valid channel voltages', ' V' in dlg.locator('[data-step=b]').inner_text())
            shot(pg,'Galvani-2.3-RLC-Ringing')
        pg.keyboard.press('Escape')
        expect(dlg).not_to_be_visible()


def reference_overlay(pg,work):
    input_board(pg,work)
    power(pg)
    dlg=scope(pg)
    run=dlg.locator('[data-step=run]')
    run.click()
    pin=dlg.locator('[data-step=pin]')
    pin.click()
    check('Pin reference snapshots both actual captured channels',
          dlg.locator('.gt23-reference').count()==2)
    pg.keyboard.press('Escape')
    expect(dlg).not_to_be_visible()
    pg.locator('[data-component-id="R1"] .gb-handle').click()
    resistance=pg.locator('#inspector').get_by_label('Resistance',exact=True)
    resistance.fill('2000')
    resistance.press('Enter')
    dlg=scope(pg)
    check('Component edit invalidates stale live export',dlg.locator('[data-step=csv]').is_disabled())
    run.click()
    check('Reference overlays matching topology after component value changes',
          dlg.locator('.gt23-reference').count()==2)
    _,rows=download_capture(pg,dlg,work)
    _,new=near(rows,.001)
    check('New capture reflects the edited resistor and not a canned trace',
          math.isclose(new,10*(1-math.exp(-.5)),abs_tol=.02),new)
    dlg.locator('[data-step=duration]').fill('3')
    run.click()
    check('Mismatched time window suppresses an incomparable reference',
          dlg.locator('.gt23-reference').count()==0)
    pg.keyboard.press('Escape')
    expect(dlg).not_to_be_visible()

def connections(pg,work):
    input_board(pg,work,broken=True)
    n=pg.locator('.gb-module').count()
    menu(pg,'Wiring inspector')
    dlg=pg.locator('#g23-connections-dialog')
    expect(dlg).to_be_visible()
    content=dlg.inner_text()
    check('Wiring inspector flags explicitly shorted DC supply',bool(re.search(r'short|both supply jacks are directly joined',content,re.I)))
    check('Wiring inspector lists actual joined terminal IDs',all(x in content for x in ('V1','OSC1')))
    shot(pg,'Galvani-2.3-Wiring-Inspector')
    search=dlg.get_by_label('Find a jack')
    search.fill('R1')
    check('Search only retains net groups containing the requested device',
          dlg.locator('.diag23-card:visible').count()==2)
    search.fill('__not_a_jack__')
    check('Unknown search yields no group',dlg.locator('.diag23-card:visible').count()==0)
    search.fill('')
    dlg.locator('.diag23-terminal[data-id="OSC1"][data-pin="a+"]').click()
    expect(dlg).not_to_be_visible()
    check('Selecting a diagnostic jack returns focus to that physical socket',
          pg.locator('[data-component-id="OSC1"] [data-pin="a+"]').evaluate('e=>e===document.activeElement'))
    check('Inspection does not mutate bench equipment',pg.locator('.gb-module').count()==n)

def mobile(pg):
    w=pg.evaluate('innerWidth')
    change_preset(pg,'step23-rc')
    power(pg)
    scope(pg)
    dlg=pg.locator('#g23-step-dialog')
    run=dlg.locator('[data-step=run]')
    run.tap()
    check(f'{w} px step response runs without horizontal overflow',
          pg.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
          and dlg.evaluate('e=>e.scrollWidth<=e.clientWidth+1'))
    shot(pg,'Galvani-2.3-Mobile-Step')
    dlg.get_by_role('button',name=re.compile(r'^close',re.I)).first.tap()
    expect(dlg).not_to_be_visible()
    check(f'{w} px touch Close keeps board state intact',
          pg.locator('#power-toggle').get_attribute('aria-pressed')=='true')

with tempfile.TemporaryDirectory(prefix='galvani23-qa-') as name, sync_playwright() as pw:
    work=Path(name)
    html=work/'Galvani 2.3 detached.html'
    shutil.copyfile(source,html)
    browser=pw.chromium.launch(executable_path=args.chrome,args=['--no-sandbox','--disable-dev-shm-usage'])
    for group in (step_tests,reference_overlay,connections):
        page=make_page(browser,html)
        section(group,page,work)
        page.context.close()
    page=make_page(browser,html,320,850)
    section(mobile,page)
    page.context.close()
    browser.close()
check('No HTTP(S) requests or console errors',not requests and not errors,(requests,errors))
print(f'{sum(passed)}/{len(passed)} checks passed.')
raise SystemExit(0 if all(passed) else 1)
