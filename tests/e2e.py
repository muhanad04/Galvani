"""Behavioral checks against Galvani's app or the exported single-file bench.

Usage: python tests/e2e.py [path/to/Galvani.html] [--chrome /path/to/chromium]
Optional --screenshots DIR. Install playwright and a Chromium browser first.
All interactions use the rendered interface, never app state or solver helpers.
"""
import sys, os, argparse, tempfile, json, re, hashlib
from pathlib import Path
from math import isclose
from playwright.sync_api import expect, sync_playwright
from support import accept_dialogs

p = argparse.ArgumentParser()
p.add_argument("html", nargs="?", default=str(Path(__file__).resolve().parents[1] / "Open_Galvani.html"))
p.add_argument("--chrome", default=os.environ.get("CHROME_BIN"))
p.add_argument("--screenshots")
args = p.parse_args()
url = Path(args.html).resolve().as_uri()
print("Testing",Path(args.html).name,hashlib.sha256(Path(args.html).read_bytes()).hexdigest(),flush=True)
art = Path(args.screenshots) if args.screenshots else None
if art: art.mkdir(parents=True, exist_ok=True)
errs, external, checks, pages = [], [], [], []
def check(name, ok, detail=""):
    checks.append((name, bool(ok), str(detail)))
    print(("PASS" if ok else "FAIL") + ": " + name + (" | " + str(detail) if detail!="" else ""), flush=True)
def run(name, fn):
    try: fn()
    except Exception as exc: check(name, False, (type(exc).__name__+": "+str(exc)).split("Call log:")[0][:430])
def near(x,y,tol=.01): return abs(float(x)-y)<tol
def unit_text(el): return " ".join(el.inner_text().split())
def module(pg, id): return pg.locator('[data-component-id="'+id+'"]')
def pin(pg,id,pin): return module(pg,id).locator('[data-pin="'+pin+'"]')
def plus(pg,kind): return pg.locator('#palette [data-kind="'+kind+'"] .gv-palette-add')
def arm(pg,kind): return pg.locator('#palette [data-kind="'+kind+'"] .gv-palette-arm')
def count(pg): return pg.locator('.gb-module').count()
def leads(pg): return pg.locator('.gb-wire-hit').count()
def power(pg):
    b=pg.locator('#power-toggle')
    if b.get_attribute('aria-pressed')!='true': b.click()
def values(pg): return [float(x.replace('−','-')) for x in pg.locator('.gp-digits').all_inner_texts()]
def position(pg,id): return module(pg,id).evaluate('el=>[el.offsetLeft,el.offsetTop]')
def capture(pg,name):
    if art: pg.screenshot(path=str(art/(name+'.png')),animations='disabled')
def openpage(br,width=1440,height=960,touch=False):
    cx=br.new_context(viewport={'width':width,'height':height}, has_touch=touch, is_mobile=touch,
                      device_scale_factor=1, accept_downloads=True, reduced_motion='reduce')
    pg=cx.new_page();pg.set_default_timeout(int(os.getenv("GALVANI_TEST_TIMEOUT_MS","10000")));pages.append(pg)
    pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.on('console',lambda m:errs.append(m.text) if m.type=='error' else None)
    pg.on('request',lambda req:external.append(req.url) if req.url.startswith(('http:', 'https:')) else None)
    accept_dialogs(pg)
    pg.goto(url);pg.locator('.gb-module').first.wait_for();pg.evaluate('document.fonts.ready');return pg
def fixture(pg,key): pg.locator('#exercise-select').select_option(key)
def template(pg):
    check('01 single bench, no tabs', pg.get_by_role('tab').count()==0 and all(pg.locator(s).is_visible() for s in ('#palette','#board','#inspector','#instruments')))
    check('01 real initial circuit, power off',count(pg)==5 and leads(pg)==6 and pg.locator('#power-toggle').get_attribute('aria-pressed')=='false',(count(pg),leads(pg)))
    power(pg);check('01 equal resistors give 6 V in rail and on module',values(pg)==[6] and unit_text(module(pg,'VM1')).split().count('6')>0,unit_text(pg.locator('#instruments')));capture(pg,'01-divider')
def searchplace(pg):
    fixture(pg,'empty')
    q=pg.locator('#palette input[type=search]');q.fill('ohm')
    check('02 search finds resistor',arm(pg,'resistor').is_visible())
    q.fill('nonexistent');check('02 clear and no matches',pg.get_by_text('No matching equipment.').is_visible());q.press('Escape')
    plus(pg,'resistor').click();check('02 plus adds one module',count(pg)==1)
    arm(pg,'capacitor').click(); board=pg.locator('.gb-scroll'); bb=board.bounding_box()
    pg.mouse.click(bb['x']+bb['width']*.7,bb['y']+bb['height']*.58)
    check('02 armed board click places capacitor',module(pg,'C1').count()==1)
    arm(pg,'inductor').drag_to(board,target_position={'x':int(bb['width']*.33),'y':int(bb['height']*.73)})
    check('02 native drag from library places inductor',module(pg,'L1').count()==1)
def fromempty(pg):
    fixture(pg,'empty')
    for kind in ('dc-source','resistor','voltmeter','ground'): plus(pg,kind).click()
    for a,ap,b,bp in [('V1','p','R1','a'),('R1','b','V1','n'),('VM1','p','R1','a'),('VM1','n','R1','b'),('GND1','g','V1','n')]:
        pin(pg,a,ap).click();pin(pg,b,bp).click()
    check('03 build a four-part, five-lead circuit from blank',count(pg)==4 and leads(pg)==5,(count(pg),leads(pg)))
    power(pg);check('03 from-scratch voltage 12 V',values(pg)==[12],unit_text(pg.locator('#instruments')))
    capture(pg,'03-from-empty')
def mechanical(pg):
    fixture(pg,'divider');pg.select_option('#g24-layout','free');power(pg);h=module(pg,'R1').locator('.gb-handle');pos=position(pg,'R1')
    b=h.bounding_box();x,y=b['x']+b['width']*.5,b['y']+b['height']*.5
    before=pg.locator('.gb-wire').first.get_attribute('d');pg.mouse.move(x,y);pg.mouse.down();pg.mouse.move(x+49,y+42,steps=9);pg.mouse.up()
    check('04 drag moves connected module and lead path follows without changing voltage',position(pg,'R1')!=pos and pg.locator('.gb-wire').first.get_attribute('d')!=before and leads(pg)==6 and values(pg)==[6])
    pos=position(pg,'R1');h.focus();h.press('ArrowRight')
    check('04 single arrow nudges by a grid cell',position(pg,'R1')[0]>pos[0],(pos,position(pg,'R1')))
    h.press('Delete');check('04 delete removes module and adjacent leads',count(pg)==4 and leads(pg)==4,(count(pg),leads(pg)))
    pg.locator('#undo').click();check('04 Undo restores the module, leads and voltage',count(pg)==5 and leads(pg)==6 and values(pg)==[6])
    pg.locator('#redo').click();check('04 Redo repeats deletion',count(pg)==4 and leads(pg)==4)
def experiment(pg):
    fixture(pg,'divider');power(pg);module(pg,'R2').locator('.gb-handle').click();editor=pg.get_by_label('Resistance',exact=True)
    editor.fill('2000');editor.press('Enter')
    check('05 measured response after doubling R2 is 8 V',values(pg)==[8],unit_text(pg.locator('#instruments')))
    editor.fill('-1');editor.press('Enter')
    check('05 invalid negative resistance does not alter reading',values(pg)==[8] and editor.get_attribute('aria-invalid')=='true')
def ac(pg):
    fixture(pg,'parallel');power(pg);check('06 independent branch currents conserve charge, in mA',values(pg)==[18,12,6] and pg.locator('.gp-read-unit').all_inner_texts()==['mA']*3,(values(pg),pg.locator('.gp-read-unit').all_inner_texts()))
    fixture(pg,'rc');power(pg);ch=pg.locator('.gp-channel-val').all_inner_texts();ph=pg.locator('.gp-phase').all_inner_texts()
    check('06 RC at cutoff gives 5 and 3.536 V RMS, −45°',len(ch)==2 and near(ch[0].split()[0],5) and near(ch[1].split()[0],3.5355) and near(ph[1].replace('−','-').replace('°',''),-45),(ch,ph))
    check('06 rail plots both solved waveforms',pg.locator('.gp-scope-chart path').count()==2)
    face=module(pg,'OSC1').locator('.gb-face svg path[d]')
    paths=[s for s in face.evaluate_all('els=>els.map(e=>e.getAttribute("d"))') if s and len(s)>60]
    check('06 oscilloscope face mirrors solved waveforms',len(paths)>=2,len(paths))
    if len(paths)>=2:
        y=[[float(i) for i in re.findall(r'[ML][-+0-9.]+[ ,]([-+0-9.]+)',d)] for d in paths[:2]]
        peak=[(max(c)-min(c))/2 for c in y]
        shift=(y[1].index(min(y[1]))-y[0].index(min(y[0])))/((len(y[0])-1)/2)
        check('06 mini-scope A/B share one scale and B lags by 1/8 cycle',isclose(peak[1]/peak[0],2**-.5,abs_tol=.004) and isclose(shift,.125,abs_tol=.021),(round(peak[1]/peak[0],4),shift))
    capture(pg,'06-RC')
    # Disarm B at its own socket; the other channel must keep measuring and drawing.
    module(pg,'OSC1').locator('.gb-handle').click()
    unplug=pg.locator('#inspector button[aria-label*="Disconnect"][aria-label*="B+"]')
    unplug.click()
    face=module(pg,'OSC1').locator('.gb-scope')
    check('06 unplugging B preserves A and does not draw a false zero',face.locator('.trace-A').count()==1 and face.locator('.trace-B').count()==0 and pg.locator('.gp-scope-chart .gp-trace-A').count()==1 and pg.locator('.gp-scope-chart .gp-trace-B').count()==0)
    pg.locator('#power-toggle').click()
    check('06 power off removes all traces',face.locator('path').count()==0 and pg.locator('.gp-scope-chart').count()==0)

    fixture(pg,'rlc');power(pg);check('06 resonant series circuit measures 50 mA',len(values(pg))==1 and near(values(pg)[0],50) and pg.locator('.gp-read-unit').inner_text()=='mA',unit_text(pg.locator('#instruments')))
def bank(pg):
    fixture(pg,'switched-load');power(pg)
    face=module(pg,'RL1')
    actual=[]
    for bits in range(8):
        for n in range(3):
            r=face.locator('[data-field="s'+str(n+1)+'"]')
            if (r.get_attribute('aria-pressed')=='true')!=bool(bits&(1<<n)):r.click()
        current,voltage=values(pg); units=pg.locator('.gp-read-unit').all_inner_texts()
        in_mA=current*({'A':1000,'mA':1,'µA':.001}[units[0]])
        actual.append(round(in_mA,5))
        assert near(in_mA,bits*5) and near(voltage,22) and units[1]=='V',(bits,current,voltage,units)
    check('06 all eight front-panel load-bank combinations measure predicted current at 22 V',True,actual)
    capture(pg,'06-load-bank')
def io(pg):
    fixture(pg,'divider');power(pg);f=pg.locator('#project-name');f.fill('QA bench – Δ');f.press('Tab')
    with tempfile.TemporaryDirectory() as td:
        path=Path(td)/'bench.json'
        with pg.expect_download() as info: pg.locator('#save-project').click()
        info.value.save_as(path);raw=json.loads(path.read_text())
        check('07 local export matches circuit, deenergized',raw['board']['power']==False and len(raw['board']['wires'])==6 and raw['board']['name']=='QA bench – Δ')
        pg.locator('#new-project').click()
        with pg.expect_file_chooser() as info: pg.locator('#open-project').click()
        info.value.set_files(path);expect(f).to_have_value('QA bench – Δ')
        check('07 new and reopen restores modules, wire count and safe power state',count(pg)==5 and leads(pg)==6 and pg.locator('#power-toggle').get_attribute('aria-pressed')=='false')
        power(pg);check('07 round trip still solves 6 V',values(pg)==[6])
        pg.locator('#project-file').set_input_files({'name':'bad.json','mimeType':'application/json','buffer':b'{broken'})
        expect(pg.locator('#status')).to_contain_text('not a valid')
        check('07 invalid file leaves existing board intact',count(pg)==5 and values(pg)==[6])
def mobile(br,w):
    pg=openpage(br,w,844 if w==390 else 700,True)
    check(f'08 {w} px: controls fit page width',pg.evaluate('document.documentElement.scrollWidth<=innerWidth'))
    check(f'08 {w} px: library collapsed; board visible',not pg.locator('.gs-library').get_attribute('open') and pg.locator('#board').is_visible())
    pg.locator('#power-toggle').tap();check(f'08 {w} px: power and readout work by touch',values(pg)==[6])
    # Tap two actual board jacks; already-wired endpoints are reused to exercise tapping without desk-sized pointers.
    fixture(pg,'empty');pg.locator('.gs-library summary').tap()
    plus(pg,'dc-source').tap();plus(pg,'resistor').tap()
    if pg.locator('.gs-library').evaluate('e=>e.open'):pg.locator('.gs-library summary').tap()
    a=pin(pg,'V1','p');b=pin(pg,'R1','a');a.tap();b.tap();check(f'08 {w} px: patch via touch only',leads(pg)==1)
    bb=a.bounding_box();check(f'08 {w} px: touch socket >=24 CSS px or has 24 px horizontal spacing',bb['width']>=24 or module(pg,'V1').locator('[data-pin="n"]').bounding_box()['x']-bb['x']>=24,round(bb['width'],1))
    fixture(pg,'divider');pg.wait_for_timeout(150);capture(pg,f'08-mobile-{w}')
    # Mobile bench must re-fit after a hand-built circuit, not just on first load.
    if w==390:
        # Phones open the rack at a readable size; Fit shows all of it.
        pg.get_by_role('button',name='Fit modules in view').tap();pg.wait_for_timeout(150)
        visible=pg.locator('.gb-module').evaluate_all("els=>els.every(e=>{const r=e.getBoundingClientRect(),b=e.closest('.gb-scroll').getBoundingClientRect();return r.left>=b.left-1&&r.right<=b.right+1})")
        check('08 Fit shows the whole bench on 390px after manual placement',visible)

def keyboard(pg):
    fixture(pg,'empty');plus(pg,'resistor').focus();pg.keyboard.press('Enter')
    check('09 keyboard can add equipment',count(pg)==1)
    arm(pg,'voltmeter').focus();pg.keyboard.press('Enter');pg.locator('.gb-scroll').focus();pg.keyboard.press('Enter')
    check('09 keyboard can choose placement and confirm',count(pg)==2)
    a=pin(pg,'R1','a');b=pin(pg,'VM1','p');a.focus();pg.keyboard.press('Enter');b.focus();pg.keyboard.press('Space')
    check('09 keyboard patches two terminals',leads(pg)==1)
    a.focus();pg.keyboard.press('Enter');pg.keyboard.press('Escape');check('09 Escape clears pending lead',pg.locator('.gb-armed').count()==0)
    pg.keyboard.press('Control+z');check('09 Ctrl+Z removes last lead',leads(pg)==0)
    pg.keyboard.press('Control+Shift+z');check('09 Ctrl+Shift+Z restores lead',leads(pg)==1)
with sync_playwright() as pw:
    kw={'executable_path':args.chrome} if args.chrome else {}
    br=pw.chromium.launch(args=['--no-sandbox','--allow-file-access-from-files'],**kw)
    pg=openpage(br)
    for name,fn in [('01 layout',template),('02 placement',searchplace),('03 from empty',fromempty),('04 movement',mechanical),('05 experiments',experiment),('06 AC',ac),('06 switched-load',bank),('07 persistence',io)]:run(name,lambda fn=fn:fn(pg))
    for w in (390,320):run('08 touch '+str(w),lambda w=w:mobile(br,w))
    run('09 keyboard',lambda:keyboard(pg))
    def leadcheck():
        fixture(pg,'divider');h=module(pg,'R1').locator('.gb-handle');h.click()
        hit=pg.locator('.gb-wire-hit').first; hit.focus();hit.press('Enter')
        check('10 lead inspection shows selected path rather than stale module',pg.locator('#inspector h3').inner_text()=='Patch lead')
        c=pg.locator('.gb-wire').nth(1).get_attribute('stroke')
        hit.press('Delete')
        check('10 deleting a lead preserves module count and unrelated lead identity',leads(pg)==5 and count(pg)==5 and c==pg.locator('.gb-wire').first.get_attribute('stroke'))
        check('10 cables are strokes, not filled wedges',all(v=='none' for v in pg.locator('.gb-wire, .gb-wire-hit, .gb-print path').evaluate_all('els=>els.map(e=>getComputedStyle(e).fill)')))
    run('10 leads',leadcheck)
    check('10 no browser exceptions or error console messages',not errs,errs)
    check('10 zero external/network requests',not external,external)
    br.close()
print(f'{sum(r[1] for r in checks)}/{len(checks)} behavioral assertions passed.')
sys.exit(int(any(not r[1] for r in checks)))
