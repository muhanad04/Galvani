"""Checks the exact offline file through two Instruments menu entries."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import argparse
from support import accept_dialogs
ap=argparse.ArgumentParser();ap.add_argument('html',nargs='?',default='Open_Galvani.html');ap.add_argument('--chrome');ap.add_argument('--screenshots');args=ap.parse_args()
with sync_playwright() as p:
 br=p.chromium.launch(executable_path=args.chrome,args=['--no-sandbox']);pg=br.new_page(viewport={'width':1440,'height':900},accept_downloads=True)
 errors=[];pg.on('pageerror',lambda er:errors.append(str(er)));accept_dialogs(pg);pg.goto(Path(args.html).resolve().as_uri());pg.set_default_timeout(5000)
 def menu(label):pg.get_by_role('menuitem',name='Instruments',exact=True).click();pg.get_by_role('menuitem',name=label,exact=True).click()
 def proof(key):
  if args.screenshots:pg.screenshot(path=str(Path(args.screenshots)/('Galvani-2.4-'+key+'.png')))
 menu('Phasor analyzer…');ps=pg.locator('#g24-phasor-dialog');assert 'Turn on bench power' in ps.inner_text();ps.locator('header button').click()
 pg.locator('#exercise-select').select_option('rc');pg.locator('#power-toggle').click();menu('Phasor analyzer…');assert ps.locator('.v24-values strong').all_text_contents()==['OSC1 A','OSC1 B'];assert '−45°' in ps.locator('.v24-values').inner_text();ps.locator('[data-vector=reference]').select_option('OSC1 B');assert '45°' in ps.locator('.v24-values').inner_text();ps.locator('[data-vector=reference]').select_option('');proof('Phasor');pg.keyboard.press('Escape')
 menu('Oscilloscope…');sc=pg.locator('#g24-scope-dialog');assert '5 V RMS' in sc.locator('.v24-values').inner_text();sc.locator('[data-vector=cycles]').select_option('1');sc.locator('input[type=range]').fill('0');assert '7.071 V' in sc.locator('.v24-values').inner_text();proof('Oscilloscope');sc.locator('header button').click();assert not errors,errors
 print('PASS: unpowered phasor; 2 RC phasors; phase reference; RMS to peak; one cycle; cursor; Escape; no page errors.');br.close()
