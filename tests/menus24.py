"""Galvani 2.4: user-level menu, persistence, data table, and worksheet checks.
Usage: python tests/menus24.py Open_Galvani.html --screenshots /tmp/galvani-outputs
Set CHROME_BIN to a Chromium executable, or install Playwright Chromium.
The test reads downloaded files but never touches internal application state.
"""
from pathlib import Path
import argparse, os, tempfile, json, csv, io, hashlib, math
from playwright.sync_api import sync_playwright
from support import accept_dialogs
parser=argparse.ArgumentParser()
parser.add_argument('file',nargs='?',default=str(Path(__file__).resolve().parents[1]/'Open_Galvani.html'))
parser.add_argument('--screenshots',type=Path)
parser.add_argument('--chrome',default=os.environ.get('CHROME_BIN'))
args=parser.parse_args()
file=Path(args.file).resolve()
shots=args.screenshots
if shots: shots.mkdir(parents=True,exist_ok=True)
checks=[];errors=[];net=[]
def yes(name,condition):
    assert condition,name
    checks.append(name);print('PASS',name,flush=True)
def main(browser):
    c=browser.new_context(accept_downloads=True,viewport={'width':1440,'height':900},reduced_motion='reduce')
    page=c.new_page();page.set_default_timeout(30000)
    page.on('request',lambda r: net.append(r.url) if r.url.startswith(('https:', 'http:')) else None)
    page.on('pageerror',lambda e: errors.append(str(e)))
    accept_dialogs(page)
    page.goto(file.as_uri());page.wait_for_selector('#menus24 [aria-haspopup=menu]');page.evaluate('document.fonts.ready')
    title=lambda n:page.locator('#menus24').get_by_role('menuitem',name=n,exact=True)
    cmd=lambda name:page.locator('[role=menu]:visible [data-command="'+name+'"]')
    def act(name,entry):
        title(name).click();cmd(entry).click()
    def close(dlg): dlg.get_by_role('button',name='Close',exact=False).first.click()
    def download(action):
        with page.expect_download() as d: action()
        return Path(d.value.path()).read_text(encoding='utf-8')
    def openfile(data):
        with page.expect_file_chooser() as chooser: act('File','open')
        chooser.value.set_files({'name':'test.galvani.json','mimeType':'application/json','buffer':data.encode()})
    yes('Six desktop menus in documented order',page.locator('#menus24 [aria-haspopup=menu]').all_text_contents()==['File','Edit','View','Instruments','Tools','Help'])
    page.locator('#board').focus();page.keyboard.press('F10');yes('F10 focuses File',title('File').evaluate('e=>e===document.activeElement'))
    page.keyboard.press('ArrowDown');yes('Down selects first file action',cmd('new').evaluate('e=>e===document.activeElement'))
    page.keyboard.press('ArrowRight');yes('Horizontal key changes an open menu',title('Edit').get_attribute('aria-expanded')=='true')
    page.keyboard.press('Escape');yes('Escape closes menu and returns to its trigger',title('Edit').evaluate('e=>e===document.activeElement') and not page.locator('[role=menu]:visible').count())
    # A 1 MΩ / 1 MΩ divider gives 5.000 V with ideal sensing; 10 MΩ
    # across the lower resistor gives 100/21 V. Both sampled through the UI.
    options=page.locator('#exercise-select option').evaluate_all('os=>os.map(o=>[o.value,o.textContent])')
    loading=next((k for k,n in options if 'loading' in n.lower()),None)
    assert loading,options
    page.locator('#exercise-select').select_option(loading)
    act('Tools','table');dlg=page.locator('#g24-data-dialog')
    yes('No invented data with unpowered board',dlg.get_by_text('No recorded readings').is_visible() and dlg.get_by_role('button',name='Record readings').is_disabled())
    yes('Unpowered notebook tells the reader what blocks recording',dlg.get_by_text('Turn on bench power.',exact=True).is_visible())
    close(dlg);page.locator('#power-toggle').click();act('Tools','table')
    yes('Ready notebook does not repeat what the action already says',dlg.get_by_role('button',name='Record readings').is_enabled() and not dlg.get_by_text('Turn on bench power.',exact=True).is_visible() and not dlg.locator('.m24-note:visible').count())
    dlg.get_by_role('button',name='Record readings').click()
    yes('Data table records true 5 V ideal divider',dlg.locator('tbody tr').first.locator('td').nth(1).inner_text()=='5')
    close(dlg)
    page.locator('[data-kind=voltmeter][data-component-id] .gb-handle').first.click()
    page.locator('#inspector input[type=checkbox]').first.click()
    act('Tools','table');dlg.get_by_role('button',name='Record readings').click()
    row=dlg.locator('tbody tr').first.locator('td')
    yes('Finite input capture is 100/21 V',math.isclose(float(row.nth(1).inner_text()),100/21,abs_tol=2e-6))
    yes('Baseline value is explicit for matched captures',row.nth(3).inner_text()=='5')
    yes('Comparison identifies the two measured captures without a boilerplate paragraph',dlg.get_by_text('Capture 2 − capture 1',exact=True).is_visible())
    yes('Previous delta is signed and dimensionally matched',math.isclose(float(row.last.inner_text().replace('−','-')),100/21-5,abs_tol=1e-6))
    dlg.locator('[data-baseline-capture]').select_option('')
    yes('Removing baseline removes comparison text and column',not dlg.get_by_role('columnheader',name='Change').count() and not dlg.get_by_text('Capture 2 − capture 1',exact=True).count())
    dlg.locator('[data-baseline-capture]').select_option('1')
    if shots:page.screenshot(path=str(shots/'Galvani-2.4-Data-Table.png'),animations='disabled',timeout=90000)
    rows=list(csv.DictReader(io.StringIO(download(lambda:dlg.get_by_role('button',name='Export CSV').click()))))
    yes('Real CSV retains high precision, captures and 10 MΩ loading',len(rows)==2 and math.isclose(float(rows[1]['value_SI']),100/21,abs_tol=1e-10) and float(rows[1]['input_resistance_ohm'])==1e7 and rows[1]['capture']=='2' and rows[0]['input_resistance_ohm']=='')
    close(dlg)
    before=page.locator('.gb-wire-hit').count()
    act('Edit','clear');yes('Remove all removes actual leads',before>0 and page.locator('.gb-wire-hit').count()==0)
    act('Edit','undo');yes('One Undo restores every lead',page.locator('.gb-wire-hit').count()==before)
    saved=download(lambda:act('File','save'));doc=json.loads(saved)
    yes('Saved board is a valid unpowered Galvani document',doc.get('format')=='project-galvani-board' and not doc['board']['power'] and len(doc['board']['wires'])==before)
    openfile('{"format":"not-galvani"}')
    page.wait_for_function("()=>/Choose|invalid|valid|Unknown|format|expected/i.test(document.getElementById('status').textContent)")
    yes('Invalid open does not mutate live patching or power',page.locator('.gb-wire-hit').count()==before and page.locator('#power-toggle').get_attribute('aria-pressed')=='true')
    openfile(saved);page.wait_for_function("()=>document.getElementById('power-toggle').getAttribute('aria-pressed')==='false'")
    yes('Menu open restores actual board while de-energized',page.locator('.gb-wire-hit').count()==before)
    act('File','print');sheet=page.locator('#g24-worksheet-dialog')
    yes('Worksheet shows all nine real bay addresses',sheet.locator('.m24-rackplan li').count()==9)
    yes('Equipment sheet includes the active meter input',sheet.get_by_role('cell',name='Input resistance: 10 MΩ').is_visible())
    yes('Print preview lists every actual lead',sheet.get_by_role('table',name='Patch schedule').locator('tbody tr').count()==before)
    if shots:page.screenshot(path=str(shots/'Galvani-2.4-Worksheet.png'),animations='disabled',timeout=90000)
    page.emulate_media(media='print')
    yes('Print media removes shell and dialog chrome',not page.locator('.gs-application').is_visible() and not sheet.locator('.m24-actions').is_visible() and sheet.locator('.m24-printpage').is_visible())
    yes('Printed sheet keeps its document label',sheet.locator('.m24-sheet-caption').is_visible())
    raw=page.pdf();yes('Print worksheet creates real PDF',raw.startswith(b'%PDF-') and len(raw)>5000)
    page.emulate_media(media='screen');close(sheet)
    page.set_viewport_size({'width':320,'height':735});title('Help').click()
    box=page.locator('[role=menu]:visible').bounding_box();yes('320px popup stays inside viewport',box['x']>=0 and box['x']+box['width']<=320.1)
    cmd('guide').click();page.keyboard.press('Escape');yes('Help closes on Escape and restores focus',not page.locator('#g24-guide-dialog').is_visible() and title('Help').evaluate('e=>e===document.activeElement'))
    yes('No runtime errors or network resource calls',not errors and not net)
    c.close()
with sync_playwright() as p:
    br=p.chromium.launch(executable_path=args.chrome,headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
    try:main(br)
    finally:br.close()
print(f'{len(checks)} UI checks passed. SHA-256 {hashlib.sha256(file.read_bytes()).hexdigest()}.')
