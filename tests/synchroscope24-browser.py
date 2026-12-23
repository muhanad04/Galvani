"""Exercise the real offline synchroscope entry. python tests/synchroscope24-browser.py FILE --chrome /path/to/chrome [--screenshot FILE]"""
import argparse
import re
from pathlib import Path
from playwright.sync_api import sync_playwright
p=argparse.ArgumentParser();p.add_argument('file',type=Path);p.add_argument('--chrome');p.add_argument('--screenshot',type=Path);a=p.parse_args()
with sync_playwright() as pw:
    browser=pw.chromium.launch(headless=True,executable_path=a.chrome,args=['--no-sandbox','--disable-dev-shm-usage'])
    page=browser.new_page(viewport={'width':1280,'height':850},reduced_motion='reduce');errors=[];hits=[];page.on('pageerror',lambda e:errors.append(str(e)));page.on('request',lambda r:hits.append(r.url) if r.url.startswith(('http:','https:')) else None)
    page.goto(a.file.resolve().as_uri());menu=page.get_by_role('menuitem',name='Instruments',exact=True);menu.click();page.locator('[data-command="synchroscope"]').click()
    box=page.locator('#syn24-dialog');assert box.is_visible();out=lambda n: box.locator('[data-read="'+n+'"]').inner_text();cmd=lambda n:box.locator('[data-syn="'+n+'"]');fld=lambda n:box.locator('[name="'+n+'"]')
    assert out('angle')=='−60.0°' and out('period')=='5.00 s'
    cmd('step').click();assert out('angle')=='−52.8°'
    cmd('zero').click();fld('slip').fill('0');fld('slip').press('Tab');fld('seq').select_option('ACB');assert [x.inner_text() for x in box.locator('[data-v]').all()]==['0.0 V','207.8 V','207.8 V'];assert 'Opposite phase order' in out('state')
    if a.screenshot:
        box.locator('h2').focus(); a.screenshot.parent.mkdir(parents=True,exist_ok=True); page.screenshot(path=str(a.screenshot))
    fld('ratio').fill('0');fld('ratio').press('Tab');assert out('angle')=='No signal' and not box.locator('#syn24-hand').is_visible()
    cmd('reset').click();cmd('run').click()
    # Poll from here: the app's content policy forbids evaluating strings inside the page.
    for _ in range(100):
        if float(re.search(r'[0-9.]+',out('clock')).group())>=.1:break
        page.wait_for_timeout(50)
    else:raise AssertionError('The clock did not run')
    cmd('run').click();held=out('angle');page.wait_for_timeout(175);assert held==out('angle')
    page.keyboard.press('Escape');assert not box.is_visible() and menu.evaluate('e=>e===document.activeElement')
    page.set_viewport_size({'width':320,'height':640});menu.click();page.locator('[data-command="synchroscope"]').click();assert box.evaluate('e=>e.scrollWidth<=e.clientWidth+1');cmd('step').scroll_into_view_if_needed();cmd('step').click();assert not hits and not errors,(hits,errors)
    browser.close()
print('Synchroscope: offline menu, initial phase, timed manual step, phase-order trap, generator-off response, run/hold, Esc and focus return, 320px fit and no remote requests passed.')
