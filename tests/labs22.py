"""Galvani 2.2 browser acceptance: real controls, wires, exports, and analytical benchmarks."""
import argparse,csv,hashlib,io,json,math,os,re,sys,tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
p=argparse.ArgumentParser()
p.add_argument('html',nargs='?',default='Open_Galvani.html')
p.add_argument('--chrome',default=os.getenv('CHROME_BIN'))
p.add_argument('--screenshots')
p.add_argument('--only',choices=['relay','motor','fault','mobile'])
opts=p.parse_args()
src=Path(opts.html).resolve()
out=Path(opts.screenshots) if opts.screenshots else None
if out: out.mkdir(parents=True,exist_ok=True)
errors=[];http=[];checks=[]
def check(label,ok,detail=None):
    checks.append(bool(ok));print(('PASS' if ok else 'FAIL')+': '+label+(f' [{detail}]' if detail is not None else ''),flush=True)
def gate(label,f):
    try:f()
    except Exception as exc: check(label,False,' '.join(str(exc).splitlines()[:7])[:850])
def new(br,w=1440,h=1000):
    c=br.new_context(viewport={'width':w,'height':h},has_touch=w<400,is_mobile=w<400,reduced_motion='reduce',accept_downloads=True)
    pg=c.new_page();pg.set_default_timeout(9000)
    pg.on('dialog',lambda d:d.accept())
    pg.on('pageerror',lambda er:errors.append(str(er)))
    pg.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
    pg.on('request',lambda r:http.append(r.url) if r.url.startswith(('https://','http://')) else None)
    pg.goto(src.as_uri());pg.locator('.gb-jack').first.wait_for();pg.evaluate('document.fonts.ready')
    return pg
def shot(pg,name):
    if out:pg.screenshot(path=str(out/(name+'.png')),animations='disabled')
def text(e):return ' '.join(e.inner_text().split())
def board(pg,id): pg.select_option('#exercise-select',id)
def power(pg): pg.locator('#power-toggle').click()
def connect(pg,a,ap,b,bp):
    pg.locator(f'[data-component-id="{a}"] [data-pin="{ap}"]').click()
    pg.locator(f'[data-component-id="{b}"] [data-pin="{bp}"]').click()
def measure(pg,label):
    pg.locator('#measure-menu summary').click()
    pg.locator('#measure-menu').get_by_role('button',name=label,exact=True).click()
def download(pg,button):
    with tempfile.TemporaryDirectory() as d:
        with pg.expect_download() as pending:button.click()
        f=Path(d)/'export'
        file=pending.value;file.save_as(f)
        return file.suggested_filename,f.read_text()
def r(pg,key):return pg.locator('#relay-workbench [data-r="'+key+'"]')
def num(raw):return float(re.search(r'[-−+]?\d[\d,.]*(?:e[-+]?[0-9]+)?',raw,re.I).group().replace('−','-').replace(',',''))
def relay(pg):
    board(pg,'relay22')
    check('Relay preset is a real board with five modules, six leads, and power off',
          pg.locator('.gb-module').count()==5 and pg.locator('.gb-wire-hit').count()==6 and pg.locator('#power-toggle').get_attribute('aria-pressed')=='false')
    power(pg)
    shot(pg,'Galvani-2.2-Wired-Workbench')
    pg.locator('#g22-board-relay').click();pg.locator('#g22-relay-dialog[open]').wait_for()
    check('Initial capture uses real board setup, export disabled before capture',r(pg,'switch').is_enabled() and r(pg,'csv').is_disabled())
    r(pg,'compare').click()
    check('Both clamps are stored and plot current and voltage in scope',not r(pg,'clear').is_disabled() and not r(pg,'csv').is_disabled() and r(pg,'graph').locator('path').count()>=4,text(r(pg,'legend')))
    name,data=download(pg,r(pg,'csv'));rows=list(csv.DictReader(io.StringIO(data)))
    check('Relay exports CSV with actual named A/B captures and enough transient samples',
          name.endswith('.csv') and set(x['capture'].lower() for x in rows)=={'a','b'} and len(rows)>500,len(rows))
    try:
        for clamp in (.7,24):
            case=[x for x in rows if math.isclose(float(x['clamp_voltage_V']),clamp)]
            check(f'{clamp:g} V clamp: board-derived 24 V, 240 Ω, .24 H with settled 100 mA before opening',
                  all(math.isclose(float(row['supply_V']),24) and math.isclose(float(row['resistance_ohm']),240)
                    and math.isclose(float(row['inductance_H']),.24) for row in case)
                  and any(float(row['time_after_open_s'])<0 and math.isclose(float(row['coil_current_A']),.1,rel_tol=1e-6) for row in case))
            live=[row for row in case if float(row['time_after_open_s'])>=0]
            peak=max(float(row['switch_voltage_V']) for row in live)
            reverse=min(float(row['coil_voltage_V']) for row in live)
            expected=.001*math.log((.1+clamp/240)/(.02+clamp/240))
            opens=next(float(row['time_after_open_s']) for row in live if row['contact_closed']=='false')
            check(f'{clamp:g} V clamp: switch-to-ground and coil voltage signs/peaks agree with SPICE',
                  math.isclose(peak,24+clamp,abs_tol=.002) and math.isclose(reverse,-clamp,abs_tol=.002) and abs(opens-expected)<2e-5,
                  ('switch',peak,'coil',reverse,'20 mA crossing ms',opens*1000))
    except (StopIteration,KeyError,ValueError) as err:check('Validate both clamp traces',False,err)
    shot(pg,'Galvani-2.2-Relay-Capture')
    pg.locator('#relay-workbench').get_by_text('Sample cursors',exact=True).click()
    r(pg,'reference').select_option('a')
    check('Sample cursor reads stored A without replacing the plotted capture',r(pg,'graph').locator('path').count()>=4 and 'Capture A' in text(r(pg,'legend')) and '24.7 V' in text(r(pg,'cursor-data')))
    pg.keyboard.press('Escape')
    check('Escape returns to bench with wires still physically present and maintained focus',not pg.locator('#g22-relay-dialog').is_visible() and pg.locator('.gb-wire-hit').count()==6 and pg.locator('#g22-board-relay').evaluate('e=>e===document.activeElement'))
    board(pg,'relay22-wire');power(pg);measure(pg,'Relay capture')
    check('Unwired relay cannot generate a canned capture',not r(pg,'compare').is_visible() or r(pg,'compare').is_disabled())
    pg.keyboard.press('Escape')
    for ends in [('V1','p','K1','a'),('K1','b','S1','a'),('S1','b','V1','n'),
                 ('OSC1','a+','S1','a'),('OSC1','a-','V1','n'),('GND1','g','V1','n')]:connect(pg,*ends)
    pg.locator('#g22-board-relay').click()
    check('Capture is enabled for the six manually patched leads',r(pg,'compare').is_enabled())
    r(pg,'mode').select_option('single')
    check('Single shot starts disarmed by design',r(pg,'arm').is_enabled())
    r(pg,'arm').click();r(pg,'switch').click()
    check('First eligible single shot captured after opening',not r(pg,'a').is_disabled(),text(r(pg,'message')))
    r(pg,'a').click()
    check('Single-shot records once and retains a stored A trace',not r(pg,'csv').is_disabled() and not r(pg,'clear').is_disabled())
    r(pg,'switch').click();r(pg,'switch').click()
    check('Single-shot hold prevents further capture until explicitly armed',r(pg,'arm').is_enabled() and 'No capture: the trigger was not armed' in text(r(pg,'message')))
    r(pg,'switch').click();r(pg,'arm').click();r(pg,'switch').click()
    check('Re-arming permits the next real switch-opening capture','Captured' in text(r(pg,'message')))
def motor_nodes(pg):return pg.locator('.motor22')
def datum(el,k):
    target=el.get_by_text(k,exact=True).locator('..').locator('dd')
    return num(text(target.last))
def motor(pg):
    board(pg,'motor22-wire');power(pg);measure(pg,'Motor and dynamometer')
    panel=motor_nodes(pg)
    check('Unwired motor does not supply a fictitious operating point',not panel.locator('.motor22-point').count())
    pg.keyboard.press('Escape')
    for ph in 'abc':connect(pg,'PS1',ph,'M1',ph)
    pg.locator('#g22-board-motor').click()
    rd=panel.locator('.motor22-readouts')
    check('Manual ABC wiring produces a stable 8 N·m equilibrium',
          panel.locator('.motor22-point').count()==1 and math.isclose(datum(rd,'Motor torque'),8,abs_tol=.01),text(rd))
    panel.locator('select[name="mode"]').select_option('slip')
    operating=panel.locator('input[name="operating"]');operating.fill('4')
    yspeed=datum(rd,'Rotor speed');yamp=datum(rd,'Line current');yshaft=datum(rd,'Developed shaft power')
    check('At 50 Hz, 4 poles and 4% slip, 1,440 rpm and wye readings match independent complex impedance calculation',
          yspeed==1440 and math.isclose(yamp,6.40745,abs_tol=.01) and math.isclose(yshaft,2973.3333,abs_tol=.12),(yspeed,yamp,yshaft))
    panel.locator('select[name="connection"]').select_option('delta')
    darch=(datum(rd,'Rotor speed'),datum(rd,'Line current'),datum(rd,'Developed shaft power'))
    check('Delta at the same line voltage and slip retains speed, triples line current and power',
          darch[0]==yspeed and math.isclose(darch[1]/yamp,3,rel_tol=.003) and math.isclose(darch[2]/yshaft,3,rel_tol=.001),darch)
    panel.get_by_text('Power and phase readings',exact=True).click()
    phi=panel.locator('.motor22-phase tbody tr').all_inner_texts()
    check('Three balanced winding phases rendered and labelled for delta',
          len(phi)==3 and all(x in ' '.join(phi) for x in ('A–B','B–C','C–A')),phi)
    pg.locator('#g22-motor-dialog h2').first.scroll_into_view_if_needed();shot(pg,'Galvani-2.2-Motor-Dynamometer')
    panel.locator('select[name="mode"]').select_option('load');operating.fill('5000')
    check('Extreme brake loading is declared unsustainable, not an invented running point',
          panel.locator('.motor22-point').count()==0 and re.search(r'breakdown|overload',text(panel.locator('.motor22-status')),re.I),
          text(panel.locator('.motor22-status')))
    pg.keyboard.press('Escape');power(pg)
    pg.locator('#g22-board-motor').click()
    check('Turning off real bench power removes the running point',panel.locator('.motor22-point').count()==0)
def faults(pg):
    measure(pg,'Troubleshooting'); tr=pg.locator('#troubleshooting')
    ex=tr.get_by_label('Exercise',exact=True);correction=tr.get_by_label('Proposed correction',exact=True)
    apply=tr.get_by_role('button',name='Apply correction')
    start=tr.get_by_role('button',name='Start exercise')
    record=tr.get_by_role('button',name='Record readings')
    fuse='no-current';ex.select_option(fuse);start.click();power(pg)
    check('In challenge mode, a real open fuse gives zero branch current while all six leads remain',
          'AM1: 0 A' in text(tr.locator('.gt-reading')) and pg.locator('.gb-wire-hit').count()==6 and not tr.get_by_role('button',name='Show hint').is_visible(),
          text(tr.locator('.gt-reading')))
    correction.select_option('fuse');apply.click()
    check('Live-power repair is rejected explicitly', 'off' in text(tr.locator('.gt-feedback')).lower())
    record.click();power(pg);apply.click();power(pg);record.click()
    check('Replacing fuse restores physical 12 mA and 12 V',
          'AM1: 0.012 A' in text(tr.locator('.gt-reading')) and '12 V' in text(pg.locator('#instruments')),
          text(tr.locator('.gt-reading')))
    tr.get_by_label('Session notes',exact=True).fill('Observed an open meter fuse, then corrected it.')
    filename,report=download(pg,tr.get_by_role('button',name='Export session notes'))
    check('Notes export includes pre/post recordings and user notes',
          filename.endswith('.txt') and all(k in report for k in ('0 A','0.012 A','Observed an open meter fuse')))
    ex.select_option('unreadable-voltage');start.click();power(pg)
    check('Under-ranged voltmeter genuinely reports OL rather than 0 V',
          'OL' in text(tr.locator('.gt-reading')) and 'OL' in text(pg.locator('#instruments')))
    shot(pg,'Galvani-2.2-Fault-Challenge')
    power(pg);correction.select_option('range');apply.click();power(pg)
    check('Correct range restores 6 V', 'VM1: 6 V' in text(tr.locator('.gt-reading')))
    ex.select_option('divider-zero');start.click();power(pg)
    check('Visually intact faulty lead interrupts divider', 'VM1: 0 V' in text(tr.locator('.gt-reading')))
    power(pg);correction.select_option('lead');apply.click()
    check('Selecting lead repair alone does not heal hidden wire', 'Reconnect R1 B to R2 A' in text(tr.locator('.gt-feedback')))
    hit=pg.locator('.gb-wire-hit[aria-label^="Lead W2 from R1 "]').first
    hit.focus();hit.press('Delete');connect(pg,'R1','b','R2','a')
    # Some builds recognize re-patching automatically; others ask the learner to confirm it.
    if apply.is_enabled():apply.click()
    power(pg)
    check('Delete and re-patch the actual suspect wire; midpoint returns to 6 V', 'VM1: 6 V' in text(tr.locator('.gt-reading')))
    tr.locator('.gt-share > summary').click()
    tr.get_by_label('Instructions for the recipient (optional)',exact=True).fill('Measure before replacing any lead.')
    name,exercise=download(pg,tr.get_by_role('button',name='Download exercise'))
    exercise_obj=json.loads(exercise)
    check('Exercise export shares ID/mode without exposing answer or replacing board save format',
          name.endswith('.galvani-exercise.json') and exercise_obj['exercise']=='divider-zero' and exercise_obj['mode']=='challenge' and exercise_obj.get('instructions')=='Measure before replacing any lead.' and 'answer' not in exercise_obj)
def mobile(pg):
    w=pg.evaluate('innerWidth')
    board(pg,'relay22');power(pg)
    pg.locator('#measure-menu summary').tap()
    check(f'{w}px Measure menu and page fit',pg.locator('#measure-menu .gs-menu-content').evaluate('e=>e.getBoundingClientRect().right<=innerWidth+1 && document.documentElement.scrollWidth<=innerWidth+1'))
    pg.locator('#measure-menu').get_by_role('button',name='Relay capture',exact=True).tap()
    r(pg,'compare').tap()
    dialog=pg.locator('#g22-relay-dialog')
    check(f'{w}px relay dialog scrolls, does not overflow horizontally, and renders waveform',
          dialog.evaluate('e=>e.scrollWidth<=e.clientWidth+1') and r(pg,'graph').locator('path').count()>=4)
    if w==390:shot(pg,'Galvani-2.2-Mobile-Relay')
    pg.get_by_role('button',name='Close relay capture',exact=True).tap()
    check(f'{w}px close leaves live board intact',pg.locator('.gb-wire-hit').count()==6 and not dialog.is_visible())
print('Testing',src.name,hashlib.sha256(src.read_bytes()).hexdigest(),flush=True)
with sync_playwright() as pw:
    br=pw.chromium.launch(args=['--no-sandbox','--allow-file-access-from-files'],
                         **({'executable_path':opts.chrome} if opts.chrome else {}))
    for name,work in [('relay',relay),('motor',motor),('fault',faults)]:
        if opts.only and name!=opts.only:continue
        pg=new(br);gate(name,lambda:work(pg));pg.context.close()
    if not opts.only or opts.only=='mobile':
        for w in (320,390):
            pg=new(br,w,830);gate('Narrow '+str(w),lambda:mobile(pg));pg.context.close()
    check('Browser console clean; no external HTTP(S) requests',not errors and not http,(errors,http))
    br.close()
print(f'{sum(checks)}/{len(checks)} checks passed.',flush=True)
sys.exit(0 if all(checks) else 1)
