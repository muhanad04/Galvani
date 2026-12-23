"""Additional end-to-end release checks for Galvani 2.1.

python tests/extra21.py Open_Galvani.html [--chrome CHROMIUM] [--screenshots DIR]
Use tests/e2e.py for the original workbench regression. The only circuit actions
here are through real visible controls (no injecting fixture state).
"""
import argparse
import csv
import hashlib
import math
import os
import re
import sys
import tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
from support import accept_dialogs

parser=argparse.ArgumentParser()
parser.add_argument('html',nargs='?',default='Open_Galvani.html')
parser.add_argument('--chrome', default=os.environ.get('CHROME_BIN'))
parser.add_argument('--screenshots')
args=parser.parse_args()
html=Path(args.html).resolve()
url=html.as_uri()
output=Path(args.screenshots) if args.screenshots else None
if output:
    output.mkdir(parents=True,exist_ok=True)
tests=[]; errors=[]; requests=[]
def check(label,condition,detail=None):
    tests.append(bool(condition))
    print(('PASS' if condition else 'FAIL')+': '+label+(f'  ({detail})' if detail is not None else ''),flush=True)
def run(label,callback):
    try: callback()
    except Exception as ex:
        check(label,False,f'{type(ex).__name__}: {str(ex).split("Call log:")[0][:600]}')
def compact(locator): return ' '.join(locator.inner_text().split())
def fixture(pg,key): pg.locator('#exercise-select').select_option(key)
def power(pg): pg.locator('#power-toggle').click()
def item(pg,id): return pg.locator('[data-component-id="'+id+'"]')
def socket(pg,id,label): return item(pg,id).locator('[data-pin="'+label+'"]')
def place(pg,kind): pg.locator('#palette [data-kind="'+kind+'"] .gv-palette-add').click()
def visible(pg,locator):
    return locator.evaluate("e=>{const r=e.getBoundingClientRect();return r.x>=0&&r.y>=0&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1}")
def screenshot(pg,name):
    if output: pg.screenshot(path=str(output/(name+'.png')),animations='disabled')
def fresh(br,w=1440,h=960,touch=False):
    cx=br.new_context(viewport={'width':w,'height':h},has_touch=touch,is_mobile=touch,reduced_motion='reduce',accept_downloads=True)
    cx.route(re.compile(r'^https?://'), lambda r: r.abort())
    pg=cx.new_page()
    pg.set_default_timeout(int(os.getenv("GALVANI_TEST_TIMEOUT_MS","10000")))
    pg.on('pageerror',lambda error:errors.append(str(error)))
    pg.on('console',lambda entry:errors.append(entry.text) if entry.type=='error' else None)
    pg.on('request',lambda req:requests.append(req.url) if req.url.startswith(('http:','https:')) else None)
    accept_dialogs(pg)
    pg.goto(url);pg.locator('.gb-jack').first.wait_for()
    pg.evaluate('document.fonts.ready')
    return pg
def read_csv(pg,button,expected_title):
    with tempfile.TemporaryDirectory() as folder:
        csv_file=Path(folder)/'export.csv'
        with pg.expect_download() as dl:button.click()
        download=dl.value
        check('Exported file name is identifiable',expected_title in download.suggested_filename,download.suggested_filename)
        download.save_as(csv_file)
        with csv_file.open(encoding='utf-8-sig',newline='') as stream:
            return list(csv.DictReader(stream))
def shell(pg):
    check('One workspace, no tabs, tools appear as closed disclosures',
          pg.get_by_role('tab').count()==0 and pg.locator('#analysis > details[open], #evidence > details[open]').count()==0)
    power_btn=pg.get_by_role('button',name='Bench power',exact=True)
    check('Clearly named power button and affirmative OFF label',power_btn.get_attribute('aria-pressed')=='false' and compact(pg.locator('#power-state')).lower()=='off')
    power_btn.click()
    check('Power state toggles visibly to ON with stable accessible name',power_btn.get_attribute('aria-pressed')=='true' and compact(pg.locator('#power-state')).lower()=='on')
    display=pg.get_by_role('textbox', name='Bench name',exact=True)
    check('Current project name is visible and correctly labelled',display.input_value()=='DC voltage divider' and visible(pg,display))
    display.fill('Bench QA – Δ');display.press('Tab')
    check('Editing name does not interrupt measurement',display.input_value()=='Bench QA – Δ' and compact(pg.locator('.gp-digits'))=='6')
def leads(pg):
    item(pg,'R1').locator('.gb-handle').click()
    focus=pg.get_by_role('button',name='Focus leads',exact=True)
    focus.click()
    hit=pg.locator('.gb-wire-hit')
    check('Focus leads dims unrelated paths while retaining every lead and socket',
          focus.get_attribute('aria-pressed')=='true' and pg.locator('.gb-muted-lead').count()==4 and hit.count()==6 and pg.locator('.gb-jack').count()==9)
    check('Lead focus leaves circuit reading unchanged',compact(pg.locator('.gp-digits'))=='6')
    # Select one far/unrelated lead via native keyboard while dimmed.
    unrelated=hit.last
    unrelated.focus();unrelated.press('Enter')
    check('A dimmed lead remains focusable and opens its inspector',compact(pg.locator('#inspector h3'))=='Patch lead' and pg.locator('.gb-muted-lead').count()==5)
    screenshot(pg,'21-focus')
    focus.click()
    check('Turning focus mode off restores all lead visibility',focus.get_attribute('aria-pressed')=='false' and pg.locator('.gb-muted-lead').count()==0 and hit.count()==6)
def loading(pg):
    options=pg.locator('#exercise-select option').evaluate_all('els=>els.map(e=>[e.value,e.label])')
    key=next((key for key,name in options if re.search(r'(loading|meter load)',name,re.I)),None)
    if not key: raise AssertionError(f'No meter-loading exercise in {options}')
    fixture(pg,key);power(pg)
    rail=pg.locator('.gp-digits')
    check('Ideal voltmeter gives 5 V',math.isclose(float(compact(rail)),5,abs_tol=.0001),compact(pg.locator('#instruments')))
    vm=pg.locator('[data-kind="voltmeter"]').filter(has=pg.locator('.gb-handle'))
    vm.locator('.gb-handle').click()
    # Expose finite input resistance through the labelled inspector control.
    toggle=pg.locator('#inspector [role="switch"],#inspector input[type="checkbox"]').first
    label=toggle.evaluate("e=>[...e.labels].map(l=>l.textContent.trim()).join(' ')")
    check('Loading setting is described rather than hidden',re.search(r'(input|load|finite)',label,re.I),label)
    pg.locator('#evidence > .be-panel > summary').click()
    pg.get_by_role('button',name='Record readings').click()
    toggle.click()
    check('Default finite input gives 4.762 V',math.isclose(float(compact(rail)),4.762,abs_tol=.001),compact(pg.locator('#instruments')))
    resistance=pg.get_by_role('textbox',name='Input resistance',exact=True)
    if resistance.count():
        check('Finite input default displayed in dimensionally correct units',resistance.input_value() in ('10','10000000','10000'),resistance.input_value())
    pg.get_by_role('button',name='Record readings').click()
    delta=pg.locator('#evidence tbody tr td').last
    check('Compatible samples show change of −238.1 mV',pg.get_by_role('columnheader',name='Change').is_visible() and '−238.1 mV' in compact(delta),compact(delta))
    rows=read_csv(pg,pg.get_by_role('button',name='Export CSV'), 'measurements')
    check('Loaded meter CSV retains finite input and exact unrounded volts',
          len(rows)==2 and rows[0]['input_resistance_ohm']=='' and math.isclose(float(rows[1]['value_SI']),100/21,abs_tol=1e-8) and float(rows[1]['input_resistance_ohm'])==10_000_000 and rows[1]['unit']=='V',
          rows)
    pg.get_by_role('button',name='Clear log').click()
    if pg.locator('#evidence > .be-panel').evaluate('e=>e.open'):pg.locator('#evidence .be-heading').click()
    screenshot(pg,'21-meter-loading')
def sweep(pg):
    fixture(pg,'divider')
    check('Frequency analysis stays out of the way without a scope',not pg.locator('#analysis').is_visible())
    fixture(pg,'rc')
    pg.locator('#analysis > .gsw-disclosure > summary').click()
    run_button=pg.get_by_role('button',name='Run sweep',exact=True)
    check('AC sweep action is disabled with bench off',run_button.is_disabled())
    power(pg)
    f0=1/(2*math.pi*1000*1e-6)
    start=pg.get_by_label('Start (Hz)',exact=True);end=pg.get_by_label('Stop (Hz)',exact=True)
    start.fill(str(f0/10));end.fill(str(f0*10))
    old=pg.locator('#frequency-input').input_value()
    before=pg.locator('.gp-channel-val').all_text_contents()
    run_button.click()
    check('Two Bode series label gain B/A and phase B minus A without a success banner',
          not compact(pg.locator('.gsw-feedback')) and pg.locator('.gsw-series').count()==2
          and 'Gain B/A (dB)' in pg.locator('.gsw-output').text_content()
          and 'Phase B − A (°)' in pg.locator('.gsw-output').text_content())
    check('Sweep leaves main bench frequency and live readings unchanged',
          pg.locator('#frequency-input').input_value()==old and pg.locator('.gp-channel-val').all_text_contents()==before)
    rows=read_csv(pg,pg.get_by_role('button',name='Save CSV',exact=True),'sweep')
    middle=rows[30];f=float(middle['frequency_hz'])
    check('CSV endpoints and center are logarithmic around theoretical cutoff',
          len(rows)==61 and math.isclose(float(rows[0]['frequency_hz']),f0/10,rel_tol=1e-8) and math.isclose(f,f0,rel_tol=1e-8)
          and math.isclose(float(rows[-1]['frequency_hz']),10*f0,rel_tol=1e-8))
    check('RC cutoff CSV gives −3.0103 dB, −45°, 5 and 3.5355 V RMS',
          middle['status']=='ok' and math.isclose(float(middle['gain_db_b_over_a']),-3.01029995664,abs_tol=1e-8)
          and math.isclose(float(middle['phase_deg_b_minus_a']),-45,abs_tol=1e-8)
          and math.isclose(float(middle['input_v_rms_a']),5,abs_tol=1e-8)
          and math.isclose(float(middle['output_v_rms_b']),5/math.sqrt(2),abs_tol=1e-8),middle)
    pg.locator('.gsw-point-summary').scroll_into_view_if_needed()
    screenshot(pg,'21-frequency-sweep')
    start.fill(str(f0*20));run_button.click()
    check('Reversed input range receives a real validation error',re.search('greater',compact(pg.locator('.gsw-feedback')),re.I))
    start.fill(str(f0/10))
    end.focus()
    item(pg,'C1').locator('.gb-handle').click()
    editor=pg.get_by_label('Capacitance',exact=True);editor.fill('2');editor.press('Enter')
    check('Circuit modification marks previously plotted data stale',
          re.search('last run|re-run|previous',compact(pg.locator('.gsw-feedback')),re.I))
    run_button.click()
    rows=read_csv(pg,pg.get_by_role('button',name='Save CSV',exact=True),'sweep')
    check('Re-running sweep responds to updated capacitor rather than old plot',
          len(rows)==61 and math.isclose(float(rows[30]['gain_db_b_over_a']),-6.98970004336,abs_tol=1e-7))
def evidence(pg):
    fixture(pg,'empty')
    name=pg.get_by_role('textbox',name='Bench name',exact=True)
    name.fill('=1+1');name.press('Tab')
    for kind in ('dc-source','voltmeter'):place(pg,kind)
    for a,b in (('p','n'),('n','p')):
        socket(pg,'V1',a).click();socket(pg,'VM1',b).click()
    log=pg.locator('#evidence > .be-panel')
    if not log.evaluate('e=>e.open'):log.locator(':scope > summary').click()
    add=pg.get_by_role('button',name='Record readings',exact=True)
    check('Capture action cannot add a false power-off reading',add.is_disabled())
    power(pg)
    check('Reversed leads produce a negative reading',float(compact(pg.locator('.gp-digits')).replace('−','-'))==-12)
    add.click()
    fixture(pg,'rc');power(pg)
    if not log.evaluate('e=>e.open'):log.locator(':scope > summary').click()
    add.click()
    rows=read_csv(pg,pg.get_by_role('button',name='Export CSV',exact=True),'measurements')
    dc,a,b=rows
    check('CSV retains a signed DC reading and protects formula-like project names',
          float(dc['value_SI'])==-12 and dc['unit']=='V' and dc['mode']=='DC' and not dc['phase_deg'] and not dc['frequency_Hz']
          and dc['bench']=="'=1+1",dc)
    check('Incompatible AC and DC captures do not display a spurious delta',not pg.get_by_role('columnheader',name='Change').is_visible())
    check('CSV explicitly identifies both AC scope channels, RMS, phase, units and capture number',
          len(rows)==3 and (a['channel'],b['channel'])==('A','B') and a['mode']==b['mode']=='AC RMS' and a['unit']==b['unit']=='V'
          and a['capture']==b['capture']=='2' and math.isclose(float(b['value_SI']),5/math.sqrt(2),rel_tol=1e-10)
          and math.isclose(float(b['phase_deg']),-45,abs_tol=1e-8) and float(b['frequency_Hz'])>159,b)
    screenshot(pg,'21-measurement-log')
    pg.get_by_role('button',name='Clear log',exact=True).click()
    check('Clearing log removes evidence and disables CSV without altering active circuit',
          pg.get_by_role('button',name='Export CSV',exact=True).is_disabled() and pg.locator('.gp-scope-chart path').count()==2)
def mobile(br,w):
    pg=fresh(br,w,844 if w==390 else 720,True)
    quick=pg.locator('#quick-reading')
    check(f'{w}px: bench name and power state stay visible; no reading while off',
          visible(pg,pg.locator('#power-state')) and visible(pg,pg.locator('#project-name'))
          and compact(pg.locator('#power-state'))=='Off'
          and pg.locator('#power-toggle').get_attribute('aria-pressed')=='false'
          and compact(quick)=='—')
    check(f'{w}px: actual project text fits the input without clipping',
          pg.locator('#project-name').evaluate("""e=>{const c=getComputedStyle(e),m=document.createElement('canvas').getContext('2d');m.font=c.font;return m.measureText(e.value).width<=e.clientWidth-parseFloat(c.paddingLeft)-parseFloat(c.paddingRight)+1}"""))
    pg.locator('#power-toggle').tap()
    text=compact(quick)
    check(f'{w}px: actionable signed measurement visible without scrolling',visible(pg,quick) and re.search(r'6\s*V',text),text)
    screenshot(pg,f'21-mobile-{w}')
    fixture(pg,'rc');pg.locator('#power-toggle').tap()
    text=compact(quick)
    check(f'{w}px: AC summary does not require horizontal page scrolling',
          visible(pg,quick) and pg.evaluate('document.documentElement.scrollWidth<=innerWidth') and 'V' in text,text)
    pg.locator('#analysis > .gsw-disclosure > summary').tap()
    pg.get_by_role('button',name='Run sweep',exact=True).tap()
    check(f'{w}px: open analysis fits without horizontal overflow',
          pg.locator('.gsw-series').count()==2 and pg.evaluate('document.documentElement.scrollWidth<=innerWidth'))
    pg.context.close()

print('Testing',html.name,hashlib.sha256(html.read_bytes()).hexdigest(),flush=True)
with sync_playwright() as pw:
    b=pw.chromium.launch(args=['--no-sandbox','--allow-file-access-from-files'],
                        **({'executable_path':args.chrome} if args.chrome else {}))
    d={k:v for k,v in [('Shell',shell),('Focus mode',leads),('Loading',loading),('Frequency sweep',sweep),('Evidence export',evidence)]}
    pg=fresh(b)
    for label,callback in d.items():run(label,lambda callback=callback:callback(pg))
    for width in (390,320):run('Mobile '+str(width),lambda width=width:mobile(b,width))
    check('No JS or browser console errors',not errors,errors)
    check('No HTTP(S) requests',not requests,requests)
    b.close()
print(f'{sum(tests)}/{len(tests)} additional release assertions passed.')
sys.exit(0 if all(tests) else 1)
