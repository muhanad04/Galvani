"""Exercise the real three-phase workbench on the bundled portable HTML."""
import argparse, os
from pathlib import Path
from playwright.sync_api import expect, sync_playwright

ap=argparse.ArgumentParser(description=__doc__)
ap.add_argument('html',type=Path)
ap.add_argument('--chrome',default=os.getenv('CHROME_BIN'))
ap.add_argument('--proof',type=Path)
opt=ap.parse_args()
ok=0

def check(message,condition):
    global ok
    assert condition,message
    print('PASS',message,flush=True)
    ok+=1

def session(browser,w=1440,h=900,touch=False):
    ctx=browser.new_context(offline=True,viewport={'width':w,'height':h},has_touch=touch,is_mobile=touch,reduced_motion='reduce')
    p=ctx.new_page()
    p.set_default_timeout(16000)
    p.on('dialog',lambda d:d.accept())
    p.goto(opt.html.resolve().as_uri(),wait_until='domcontentloaded',timeout=90000)
    p.locator('.gb-jack').first.wait_for()
    return p

def module(page,id):
    return page.locator(f'.gb-module[data-component-id="{id}"]')

def socket(page,id,pin):
    return module(page,id).locator(f'.gb-jack[data-pin="{pin}"]')

def wire(page,x,a,y,b):
    socket(page,x,a).press('Enter')
    socket(page,y,b).press('Enter')

def show_inspector(page):
    page.get_by_role('menubar').get_by_role('menuitem',name='Tools',exact=True).click()
    page.get_by_role('menu').get_by_role('menuitem',name='Wiring inspector…',exact=True).click()
    d=page.locator('#g23-connections-dialog')
    expect(d).to_be_visible()
    return d

def report_screenshot(p,name):
    if opt.proof:
        opt.proof.mkdir(parents=True,exist_ok=True)
        p.screenshot(path=opt.proof/name,animations='disabled',timeout=25000)

with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=opt.chrome,args=['--no-sandbox','--disable-dev-shm-usage'])
    p=session(b)
    load=p.locator('#exercise-select')
    load.select_option('empty')
    power=p.locator('#power-toggle')
    mode=p.locator('#mode-select')
    for kind in ('three-phase-source','resistor','voltmeter'):
        p.locator(f'#palette [data-kind="{kind}"] .gv-palette-add').first.click()
    face=module(p,'PS1').locator('.gb-3p-face')
    check('rack supply exposes exactly A/B/C (no fictitious neutral)',
          module(p,'PS1').locator('.gb-jack').evaluate_all("xs=>xs.map(e=>e.dataset.pin)")==['a','b','c'])
    check('default setting 400 V line-to-line RMS and ABC, inactive in DC',
          '400 V' in face.inner_text() and 'L-L RMS' in face.inner_text() and 'ABC' in face.inner_text() and face.get_attribute('data-supply-state')=='dc-inactive')
    wire(p,'PS1','a','R1','a')
    wire(p,'PS1','b','R1','b')
    wire(p,'PS1','a','VM1','p')
    wire(p,'PS1','b','VM1','n')
    power.click()
    check('powered DC faces remain inactive',face.get_attribute('data-supply-state')=='dc-inactive')
    d=show_inspector(p)
    check('patched three-phase source reports DC inactivity and names AC', 'inactive in DC mode. Select AC' in d.inner_text())
    p.keyboard.press('Escape')
    mode.select_option('ac')
    check('AC power indication reflects selected mode and bench power',face.get_attribute('data-supply-state')=='ac-enabled')
    check('two phase terminals can produce a valid 400 V RMS reading', '400 V RMS' in p.locator('#quick-reading').inner_text())
    d=show_inspector(p)
    check('same two-phase circuit has no missing-phase or stale DC warning in AC',not d.locator('.diag23-notices').is_visible())
    p.keyboard.press('Escape')
    module(p,'PS1').locator('.gb-handle').press('Enter')
    voltage=p.get_by_role('textbox',name='Line-to-line RMS voltage')
    voltage.fill('208')
    voltage.press('Enter')
    p.get_by_role('switch',name='Reverse phase order (ACB)').press('Space')
    frequency=p.locator('#frequency-input')
    frequency.fill('72')
    frequency.press('Tab')
    check('changing generic controls updates setpoint, phase order and frequency directly on face',
          all(term in face.inner_text() for term in ('208 V','ACB','72 Hz')))
    check('208 V setpoint changes the live meter, not just the faceplate', '208 V RMS' in p.locator('#quick-reading').inner_text())
    report_screenshot(p,'Galvani-2.8-three-phase-line-line.png')
    wire(p,'PS1','a','PS1','b')
    d=show_inspector(p)
    check('mixed phase short names A/B and suggests actual correction',
          'phase jacks A / B share a patch net' in d.inner_text() and 'open the joining switch' in d.inner_text())
    p.keyboard.press('Escape')
    load.select_option('motor22')
    power.click()
    check('dedicated motor source clearly identifies the Motor bench as its control', 'MOTOR BENCH' in face.inner_text() and '400 V' in face.inner_text())
    p.locator('#g22-board-motor').click()
    m=p.locator('#g22-motor-dialog')
    expect(m).to_be_visible()
    motor_voltage=m.locator('[name=lineV]')
    motor_voltage.fill('230')
    motor_voltage.press('Tab')
    motor_frequency=m.locator('[name=frequency]')
    motor_frequency.fill('60')
    motor_frequency.press('Tab')
    p.keyboard.press('Escape')
    check('dedicated panel shows effective dynamometer settings (230 V, 60 Hz, ABC)',all(term in face.inner_text() for term in ('230 V','60 Hz','ABC')))
    p.context.close()
    p=session(b,390,844,True)
    p.locator('#exercise-select').select_option('motor22')
    phase=module(p,'PS1')
    phase.locator('.gb-handle').scroll_into_view_if_needed()
    check('phone fascia fits its plate and does not overlap terminal hit targets',phase.evaluate("""e=>{
      const a=e.querySelector('.gb-3p-face').getBoundingClientRect(),box=e.getBoundingClientRect();
      const top=Math.min(...Array.from(e.querySelectorAll('.gb-jack')).map(j=>j.getBoundingClientRect().top));
      return a.left>=box.left && a.right<=box.right && a.bottom<=top+1;
    }"""))
    check('phone has no document-width overflow',p.evaluate('document.documentElement.scrollWidth<=innerWidth+1'))
    p.context.close()
    b.close()
print(f'{ok} checks passed.',flush=True)
