"""Exercise producer provenance and v1 file interoperability through offline browser UI."""
import argparse
import json
import re
from pathlib import Path
from playwright.sync_api import expect,sync_playwright
from support import accept_dialogs

p=argparse.ArgumentParser()
p.add_argument('current',type=Path)
p.add_argument('historical',type=Path)
p.add_argument('--proof',type=Path,default=Path('/tmp/galvani28-notebook-proof'))
p.add_argument('--chromium',default='/usr/bin/chromium')
a=p.parse_args()
a.proof.mkdir(parents=True,exist_ok=True)

class Lab:
    def __init__(self,browser,html):
        self.context=browser.new_context(viewport={'width':1440,'height':1000},offline=True,accept_downloads=True,reduced_motion='reduce')
        self.page=self.context.new_page()
        self.page.set_default_timeout(15000)
        self.errors=[]
        self.requests=[]
        accept_dialogs(self.page)
        self.page.on('pageerror',lambda e:self.errors.append(str(e)))
        self.page.on('request',lambda r:self.requests.append(r.url) if r.url.startswith(('http:','https:')) else None)
        self.page.goto(html.resolve().as_uri(),wait_until='domcontentloaded')
        self.page.wait_for_selector('#menus24 [aria-haspopup=menu]')
        self.dialog=self.page.locator('#g24-data-dialog')
    def menu(self,name,item):
        self.page.locator('#menus24').get_by_role('menuitem',name=name,exact=True).click()
        self.page.locator(f'[role=menu]:visible [data-command="{item}"]').click()
    def start(self,fixture):
        self.page.locator('#exercise-select').select_option(fixture)
        self.page.locator('#power-toggle').click()
    def book(self):self.menu('Tools','table')
    def close(self):self.dialog.get_by_role('button',name='Close data table').click()
    def capture(self):
        self.book()
        self.dialog.get_by_role('button',name='Record readings').click()
    def archive(self,file):
        out=a.proof/file
        with self.page.expect_download() as d:self.dialog.get_by_role('button',name='Save notebook').click()
        d.value.save_as(str(out))
        return out
    def restore(self,file):
        with self.page.expect_file_chooser() as f:self.dialog.get_by_role('button',name='Open notebook…').click()
        f.value.set_files(str(file))
        expect(self.dialog.locator('.nb26-file-status')).to_contain_text(re.compile(r'\bbench (?:is )?unchanged\b',re.I))
    def details(self):
        details=self.dialog.locator('.nb26-bindings')
        if details.get_attribute('open') is None:details.locator('summary').click()
        return details
    def check(self):
        assert not self.errors and not self.requests,(self.errors,self.requests)
        self.context.close()

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=a.chromium,args=['--no-sandbox','--disable-dev-shm-usage'])
    old=Lab(browser,a.historical);old.start('divider');old.capture();legacy=old.archive('from-2.7.galvani-notebook.json')
    historical=json.loads(legacy.read_text())
    assert historical['version']==1 and 'producer' not in historical['captures'][0]['rows'][0]
    old.check()

    current=Lab(browser,a.current);current.book()
    version=current.page.locator('.gs-version').inner_text()
    build=version+'.0'
    before=current.page.locator('#project-name').input_value()
    current.restore(legacy)
    assert current.page.locator('#project-name').input_value()==before
    producer=current.details().locator('[data-capture-producer]')
    assert 'Producing build unknown' in producer.inner_text()
    old_file_backup=json.loads(current.archive('backup-after-import.galvani-notebook.json').read_text())
    assert old_file_backup['captures'][0]['rows']==historical['captures'][0]['rows']
    current.close();current.start('divider');current.capture()
    producer=current.details().locator('[data-capture-producer]')
    assert ('Galvani '+build+' · DC operating point') in producer.inner_text(),producer.inner_text()
    current.close();current.start('rc');current.capture()
    producer=current.details().locator('[data-capture-producer]')
    assert ('Galvani '+build+' · Single-frequency AC phasor') in producer.inner_text(),producer.inner_text()
    current.page.screenshot(path=str(a.proof/f'Galvani-{version}-notebook-producer.png'),animations='disabled')
    modern=current.archive(f'mixed-origin-{version}.galvani-notebook.json')
    data=json.loads(modern.read_text());rows=[c['rows'] for c in data['captures']]
    assert data['version']==1 and rows[0]==historical['captures'][0]['rows']
    assert all(r['producer']=={'build':build,'model':'dc-linear-mna'} for r in rows[1])
    assert all(r['producer']=={'build':build,'model':'ac-linear-phasor-mna'} for r in rows[2])
    current.close()
    current.menu('Help','guide')
    assert current.page.locator('#g24-guide-dialog').is_visible()
    current.check()

    # An older v1 reader accepts future producer fields and retains the numbers;
    # re-saving that older format intentionally loses the metadata it cannot see.
    old=Lab(browser,a.historical);old.book();old.restore(modern)
    flat=json.loads(old.archive('backed-up-in-2.7.galvani-notebook.json').read_text())
    assert all([{k:v for k,v in r.items() if k!='producer'} for r in current_rows]==old_capture['rows']
               for current_rows,old_capture in zip(rows,flat['captures'],strict=True))
    old.check()
    browser.close()
    print('PASS: offline old→new unknown metadata, live DC and AC producer, new→old numeric compatibility, zero network and JS errors')
