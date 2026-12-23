"""Actual file:// offline Chromium verification of portable notebook and measured XY."""
import argparse
from pathlib import Path
import csv,json,math
from playwright.sync_api import sync_playwright
from support import accept_dialogs
p=argparse.ArgumentParser()
p.add_argument('html',type=Path)
p.add_argument('--proof',type=Path,default=Path('/tmp/galvani26-notebook-proof'))
p.add_argument('--chromium',default='/tmp/reglet-chromium/chrome-shell')
a=p.parse_args()
a.proof.mkdir(parents=True,exist_ok=True)
class Lab:
    def __init__(self,browser):
        self.c=browser.new_context(viewport={'width':1440,'height':1000},accept_downloads=True,reduced_motion='reduce',offline=True)
        self.p=self.c.new_page();self.p.set_default_timeout(45000)
        accept_dialogs(self.p)
        self.errors=[];self.network=[]
        self.p.on('pageerror',lambda err:self.errors.append(str(err)))
        self.p.on('request',lambda r:self.network.append(r.url) if r.url.startswith(('http://','https://')) else None)
        self.p.goto(a.html.resolve().as_uri(),wait_until='domcontentloaded',timeout=90000)
        self.p.wait_for_selector('#menus24 [aria-haspopup=menu]')
        self.t=self.p.locator('#g24-data-dialog')
    def menu(self,name,command):
        self.p.locator('#menus24').get_by_role('menuitem',name=name,exact=True).click()
        self.p.locator(f'[role=menu]:visible [data-command="{command}"]').click()
    def book(self):self.menu('Tools','table')
    def close(self):self.t.get_by_role('button',name='Close data table').click()
    def fixture(self,id):self.p.locator('#exercise-select').select_option(id)
    def label(self,s):el=self.p.locator('#project-name');el.fill(s);el.press('Tab')
    def power(self):self.p.locator('#power-toggle').click()
    def branch(self,n):self.p.locator(f'[data-component-id=RL1] [data-field=s{n}]').click()
    def record(self):self.book();self.t.get_by_role('button',name='Record readings').click()
    def rows(self):return self.t.locator('table[aria-label="Selected measurement capture"] tbody tr').evaluate_all('rs=>rs.map(r=>Array.from(r.cells,c=>c.innerText))')
    def save(self,button,file):
        with self.p.expect_download(timeout=25000) as d:self.t.get_by_role('button',name=button).click()
        out=a.proof/file;d.value.save_as(str(out));return out
    def open(self,path,text):
        with self.p.expect_file_chooser() as f:self.t.get_by_role('button',name='Open notebook…').click()
        f.value.set_files(str(path));self.t.get_by_text(text,exact=False).wait_for()
    def plot(self):
        tab=self.t.locator('.nb26-chart > summary')
        if self.t.locator('.nb26-chart').get_attribute('open') is None:tab.click()
        return self.t.locator('[data-notebook-xy] [data-capture]').evaluate_all('rs=>rs.map(r=>[Number(r.dataset.capture),Number(r.dataset.x),Number(r.dataset.y),Number(r.getAttribute("cx"))])')
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=a.chromium,args=['--no-sandbox','--disable-dev-shm-usage'])
    s=Lab(browser)
    s.fixture('commission');s.label('Lab 1');s.power();s.record();s.close()
    s.branch(3);s.label('Renamed during run');s.record()
    assert ['WM1 P','DC','0.33','W','0.77','−0.44'] in s.rows(),s.rows()
    s.close();s.label('Lab 1');s.branch(3);s.branch(2);s.record()
    pts=s.plot()
    assert [[n,round(x*1000),round(y*1000)] for n,x,y,_ in pts]==[[1,35,770],[2,15,330],[3,25,550]],pts
    assert pts[1][3] < pts[2][3] < pts[0][3],pts
    for n in range(1,3):assert math.isclose((pts[n][2]-pts[0][2])/(pts[n][1]-pts[0][1]),22,abs_tol=1e-9)
    s.t.locator('[data-notebook-xy]').scroll_into_view_if_needed()
    s.p.screenshot(path=str(a.proof/'notebook-xy.png'),animations='disabled')
    s.t.locator('.nb26-bindings summary').click()
    bench=s.save('Save captured setup','capture-3.galvani.json')
    assert json.loads(bench.read_text())['board']['power'] is False
    s.close();s.fixture('divider');s.label('Lab 1');s.power();s.record()
    assert s.t.locator('[data-baseline-capture] option').count()==1
    assert s.rows()==[['VM1','DC','6','V']],s.rows()
    assert 'Run 2' in s.t.locator('.nb26-run').inner_text()
    s.p.screenshot(path=str(a.proof/'notebook-namesake.png'),animations='disabled')
    s.t.locator('[data-show-capture]').select_option('3')
    by=s.t.locator('[data-xy-y]');old_y=by.input_value()
    by.select_option(next(v for v in by.locator('option').evaluate_all('options=>options.map(o=>o.value)') if json.loads(v)[0]=='VM1'))
    record=s.save('Save notebook','two-runs.galvani-notebook.json')
    cc=s.save('Export CSV','two-runs.csv')
    reloaded=json.loads(record.read_text())
    assert reloaded['format']=='project-galvani-notebook' and reloaded['version']==1
    assert reloaded['captures'][0]['run']==reloaded['captures'][2]['run']!=reloaded['captures'][3]['run']
    assert [s['revision'] for s in reloaded['captures']]==[1,2,3,1]
    assert reloaded['view']['capture']==3 and reloaded['view']['y']!=old_y
    assert len(list(csv.DictReader(cc.open())))==10
    fresh=Lab(browser);before=fresh.p.locator('#project-name').input_value();fresh.book()
    fresh.open(record,'Opened 4 captures. Bench unchanged.')
    assert fresh.p.locator('#project-name').input_value()==before
    assert fresh.t.locator('[data-show-capture]').input_value()=='3'
    assert fresh.t.locator('[data-xy-y]').input_value()==reloaded['view']['y']
    assert [round(pt[2],6) for pt in fresh.plot()]==[22,22,22]
    bad=a.proof/'not-a-notebook.json';bad.write_text('{"format":"not-a-notebook"}')
    fresh.open(bad,'Choose a Galvani notebook file')
    assert fresh.t.locator('[data-show-capture] option').count()==4
    assert not (fresh.errors or s.errors or fresh.network or s.network), (s.errors,fresh.errors,s.network,fresh.network)
    print('PASS: true numeric XY, rename, same-name isolation, snapshot export, portable notebook, exact axes restore, CSV, malformed file isolation, and no network/errors',flush=True)
    browser.close()
