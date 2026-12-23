"""Rerun the late Galvani 2.1 workbench navigation and power acceptance checks."""
import argparse
import csv
import hashlib
import math
import os
import sys
import tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
from support import accept_dialogs, open_tool

a=argparse.ArgumentParser()
a.add_argument('html',nargs='?',default='Open_Galvani.html')
a.add_argument('--chrome',default=os.environ.get('CHROME_BIN'))
a.add_argument('--screenshots')
p=a.parse_args()
file=Path(p.html).resolve()
art=Path(p.screenshots) if p.screenshots else None
if art: art.mkdir(parents=True,exist_ok=True)
results=[];errors=[];outbound=[]
def okay(title,success,detail=None):
    results.append(bool(success));print(('PASS' if success else 'FAIL')+': '+title+(f' | {detail}' if detail is not None else ''),flush=True)
def run(title,action):
    try: action()
    except Exception as err: okay(title,False,str(err).split('Call log:')[0][:400])
def text(e): return ' '.join(e.inner_text().split())
def menu(pg): return pg.locator('#m24-instruments')
def item(pg,id): return pg.locator('[data-component-id="'+id+'"]')
def bench(pg,name): pg.select_option('#exercise-select',name)
def on(pg): pg.locator('#power-toggle').click()
def choose(pg,name): open_tool(pg,name)
def cap(pg): pg.get_by_role('button',name='Record readings',exact=True).click()
def shot(pg,stem):
    if art: pg.screenshot(path=str(art/(stem+'.png')),animations='disabled')
def openpage(br,w=1440,h=1000):
    cx=br.new_context(viewport={'width':w,'height':h},has_touch=w<400,is_mobile=w<400,reduced_motion='reduce',accept_downloads=True)
    pg=cx.new_page();pg.set_default_timeout(6500)
    accept_dialogs(pg)
    pg.on('pageerror',lambda e:errors.append(str(e)))
    pg.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
    pg.on('request',lambda r:outbound.append(r.url) if r.url.startswith(('http:','https:')) else None)
    pg.goto(file.as_uri());pg.locator('.gb-jack').first.wait_for()
    pg.evaluate('document.fonts.ready')
    return pg
def menus(pg):
    m=menu(pg);m.focus();pg.keyboard.press('Enter')
    live=pg.locator('[data-command=metering]');sweep=pg.locator('[data-command=sweep]')
    okay('Instruments opens from the keyboard; no sweep control until a scope exists',live.is_visible() and sweep.is_disabled())
    okay('Opening from the keyboard lands on the first command',live.evaluate('el=>document.activeElement===el'))
    pg.keyboard.press('Enter')
    okay('Metering closes the menu and focuses its real panel heading',pg.locator('#m24-popup').is_hidden() and pg.locator('#instruments h2').evaluate('e=>e===document.activeElement'))
    m.focus();m.press('Space');pg.keyboard.press('Escape')
    okay('Escape closes menu and restores its trigger',pg.locator('#m24-popup').is_hidden() and m.evaluate('e=>e===document.activeElement'))
    m.click();pg.locator('.gs-identity').click()
    okay('Click outside dismisses the menu without leaving board',pg.locator('#m24-popup').is_hidden() and pg.get_by_role('tab').count()==0)
def scope_and_log(pg):
    bench(pg,'rc');on(pg)
    choose(pg,'Frequency sweep')
    okay('Menu opens frequency sweep and transfers focus',pg.locator('#analysis details').evaluate('e=>e.open') and pg.locator('#analysis summary').evaluate('e=>e===document.activeElement'))
    go=pg.get_by_role('button',name='Run sweep',exact=True)
    go.focus();go.press('Enter')
    output=pg.locator('.gsw-output')
    okay('Run via keyboard focuses both visible Bode plots',
          output.evaluate('e=>document.activeElement===e') and pg.locator('.gsw-series').count()==2 and output.evaluate("e=>e.getBoundingClientRect().bottom<=Math.min(innerHeight,e.closest('aside').getBoundingClientRect().bottom)+1"),
          text(pg.locator('.gsw-point-summary')))
    okay('RC default values cross cutoff while retaining 159.1549 Hz live', '-3.01' in text(pg.locator('.gsw-point-summary')).replace('−','-') and '−45°' in text(pg.locator('.gsw-point-summary')) and math.isclose(float(pg.locator('#frequency-input').input_value()),1000/math.tau,rel_tol=1e-6))
    shot(pg,'21-sweep')
    choose(pg,'Measurement log')
    trend=pg.locator('.be-trend')
    okay('Log is opened and focused by click, optional chart hidden before repeated readings',
          pg.locator('#evidence summary').first.evaluate('e=>e===document.activeElement') and not trend.is_visible(),(pg.evaluate('document.activeElement.outerHTML.slice(0,170)'),trend.is_visible(),pg.locator('#evidence details').first.evaluate('e=>e.open')))
    cap(pg)
    okay('One capture does not pretend to be a trend',not trend.is_visible())
    item(pg,'AC1').locator('.gb-handle').click()
    volts=pg.get_by_role('textbox',name='RMS voltage',exact=True)
    volts.fill('6');volts.press('Enter')
    cap(pg)
    okay('Two compatible captures expose the chart disclosure',trend.is_visible() and not trend.evaluate('e=>e.open'))
    trend.locator('summary').click();chart=trend.get_by_role('img')
    chart.wait_for()
    selector=trend.get_by_role('combobox',name='Series')
    possible=selector.locator('option').all_text_contents()
    okay('A and B are distinct selectable capture series',possible==['OSC1 A (V)','OSC1 B (V)'],possible)
    selector.select_option(label='OSC1 B (V)')
    okay('Scope B capture trend has two accurate endpoints and one segment',
          chart.locator('circle').count()==2 and chart.locator('.be-series-path').get_attribute('d').count('L')==1 and '3.536 V to 4.243 V' in chart.get_attribute('aria-label'),
          chart.get_attribute('aria-label'))
    chart.scroll_into_view_if_needed();shot(pg,'21-trend')
def power(pg):
    bench(pg,'wattmeter');on(pg)
    meter=item(pg,'WM1')
    okay('Four real wattmeter sockets are grouped for series current and parallel voltage',
          meter.locator('.gb-jack').count()==4 and 'CURRENT · SERIES' in text(meter) and 'VOLTAGE · PARALLEL' in text(meter))
    rail=pg.locator('#instruments')
    face=text(meter); watts=text(rail)
    okay('100 Ω at 5 V RMS: 250 mW face and rail, Q 0 var, S 250 mVA, PF 1',
          '250 mW' in face and '250 mW' in watts and 'Q 0 var S 250 mVA PF 1' in watts and '250 mW' in text(pg.locator('#quick-reading')),
          watts)
    shot(pg,'21-wattmeter')
    choose(pg,'Measurement log');cap(pg)
    with tempfile.TemporaryDirectory() as folder:
        with pg.expect_download() as dl:pg.get_by_role('button',name='Export CSV',exact=True).click()
        destination=Path(folder)/'power.csv';dl.value.save_as(destination)
        with destination.open(newline='',encoding='utf-8') as fp:rows=list(csv.DictReader(fp))
    actual={r['channel']:(float(r['value_SI']),r['unit']) for r in rows if r['instrument']=='WM1'}
    okay('Wattmeter CSV includes separate P/Q/S/PF columns by record with SI units',
          set(actual)=={'P','Q','S','PF'} and all(math.isclose(actual[k][0],v,abs_tol=1e-12) and actual[k][1]==u for k,v,u in [('P',.25,'W'),('Q',0,'var'),('S',.25,'VA'),('PF',1,'')]),actual)
    meter.locator('.gb-handle').click()
    pg.locator('#inspector button[aria-label*="Disconnect"][aria-label*="V−"]').click()
    okay('An unplugged potential terminal is open, not zero watt',
          'OPEN' in text(meter) and '—' in text(rail) and '250 mW' not in text(pg.locator('#quick-reading')),text(rail))
def navigation(pg):
    bench(pg,'divider');on(pg)
    board=pg.locator('.gb-scroll');paper=pg.locator('.gb-paper')
    box=board.bounding_box();x=box['x']+box['width']*.58;y=box['y']+box['height']*.33
    def world():
        return paper.evaluate("""(e,xy)=>{const r=e.getBoundingClientRect(),s=r.width/e.offsetWidth;return [(xy[0]-r.left)/s,(xy[1]-r.top)/s,s]}""",[x,y])
    before=world()
    pg.mouse.move(x,y);pg.keyboard.down('Control');pg.mouse.wheel(0,-170);pg.keyboard.up('Control')
    for _ in range(60):  # polled from here; the content policy forbids in-page evaluation
        if pg.evaluate("document.querySelector('.gb-paper').getBoundingClientRect().width/document.querySelector('.gb-paper').offsetWidth>"+str(before[2]+.1)):break
        pg.wait_for_timeout(50)
    after=world()
    okay('Ctrl+wheel retains world coordinate under the desktop cursor',math.dist(before[:2],after[:2])<2.5 and after[2]>before[2],(before,after))
    pg.mouse.move(box['x']-100,box['y']+50);pg.keyboard.down('Control');pg.mouse.wheel(0,-70);pg.keyboard.up('Control')
    pg.wait_for_timeout(125)
    okay('Global Control scroll does not zoom the patchboard outside its viewport',after[2]==world()[2])
    # Find a true empty, visible board location outside the tool buttons and modules.
    def blank():
        return board.evaluate("""e=>{let r=e.getBoundingClientRect();for(let y=r.top+42;y<r.bottom-105;y+=31){for(let x=r.left+90;x<r.right-120;x+=37){if(document.elementFromPoint(x,y)?.matches('.gb-paper'))return [x,y]}}return null}""")
    xy=blank();assert xy
    old=board.evaluate('e=>[e.scrollLeft,e.scrollTop]')
    pg.mouse.move(*xy);pg.mouse.down();pg.mouse.move(xy[0]-67,xy[1]-51,steps=7);pg.mouse.up()
    curr=board.evaluate('e=>[e.scrollLeft,e.scrollTop]')
    okay('Empty-space mouse drag pans board, not modules',curr[0]-old[0]>=60 and curr[1]-old[1]>=44
          and pg.locator('.gb-wire-hit').count()==6 and text(pg.locator('.gp-digits'))=='6',
          (old,curr))
    pg.select_option('#g24-layout','free')  # click placement at a point; the rack has bays instead
    pg.locator('#palette [data-kind="inductor"] .gv-palette-arm').click()
    xy=blank();assert xy
    arm_before=board.evaluate('e=>[e.scrollLeft,e.scrollTop]')
    pg.mouse.move(*xy);pg.mouse.down();pg.mouse.move(xy[0]-54,xy[1]-33,steps=6);pg.mouse.up()
    armed=pg.locator('#palette [data-kind="inductor"] .gv-palette-arm')
    okay('Panning with armed click placement does not mistakenly add a part',
          armed.get_attribute('aria-pressed')=='true' and item(pg,'L1').count()==0,
          (armed.get_attribute('aria-pressed'),item(pg,'L1').count(),xy,arm_before,board.evaluate('e=>[e.scrollLeft,e.scrollTop]')))
    xy=blank();assert xy;pg.mouse.click(*xy)
    okay('Subsequent intentional click still places the armed inductor',item(pg,'L1').count()==1 and armed.get_attribute('aria-pressed')=='false')
def mobile(br,w):
    pg=openpage(br,w,780)
    menu(pg).tap()
    lst=pg.locator('#m24-popup')
    okay(f'{w}px: Instruments menu does not clip against the viewport',lst.evaluate("""e=>{const r=e.getBoundingClientRect();return r.width>100&&r.left>=0&&r.right<=innerWidth+1&&document.documentElement.scrollWidth<=innerWidth}"""))
    pg.keyboard.press('Escape');open_tool(pg,'Measurement log',tap=True)
    okay(f'{w}px: touch navigation opens and focuses the log',pg.locator('#evidence summary').first.evaluate('e=>e===document.activeElement && e.parentElement.open'))
    pg.context.close()
print('Testing',file.name,hashlib.sha256(file.read_bytes()).hexdigest(),flush=True)
with sync_playwright() as pw:
    b=pw.chromium.launch(args=['--no-sandbox','--allow-file-access-from-files'],**({'executable_path':p.chrome} if p.chrome else {}))
    for label,func in [('Measurement menu',menus),('Frequency sweep and capture trend',scope_and_log),('AC power',power),('Board navigation',navigation)]:
        pg=openpage(b)
        run(label,lambda fn=func:fn(pg))
        pg.context.close()
    for w in (390,320):run('Mobile '+str(w),lambda w=w:mobile(b,w))
    okay('No browser console errors or HTTP(S) requests',not errors and not outbound,(errors,outbound))
    b.close()
print(f'{sum(results)}/{len(results)} workbench navigation and power checks passed.',flush=True)
sys.exit(0 if all(results) else 1)
