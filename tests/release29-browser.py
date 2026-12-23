"""Offline, detached Chromium checks for the Galvani 2.9 Parameter Sweep release.

No Galvani source module is imported. Test measures visible controls, native
downloads, and the unmodified workbench around the modal.
"""
import argparse
import csv
import hashlib
import io
import json
import math
import os
from pathlib import Path
import re
import runpy
import shutil
import tempfile
import xml.etree.ElementTree as ET

from playwright.sync_api import expect, sync_playwright

helpers = runpy.run_path(str(Path(__file__).with_name('release28-browser.py')))
Workbench = helpers['Workbench']
legacy = helpers['legacy']
SVG = helpers['SVG']


def close_to(actual, predicted):
    return isinstance(actual,(float,int)) and math.isclose(actual,predicted,rel_tol=2e-7,abs_tol=2e-7)


def bench_view(w):
    p=w.p
    return {
        'name':p.locator('#project-name').input_value(),
        'power':w.power_off(),
        'live':p.locator('#quick-reading').inner_text(),
        'status':p.locator('#status').inner_text(),
        'draft':p.locator('[data-bench-draft]').is_visible(),
        'undo':p.locator('#undo').is_enabled(),
        'redo':p.locator('#redo').is_enabled(),
        'leads':p.locator('.gb-wire').count(),
    }


def trace_row_values(rows,key):
    return [r[key] for r in rows]


def readcsv(path):
    return list(csv.DictReader(io.StringIO(path.read_text(encoding='utf-8-sig'))))


def load(w,key,name):
    w.select(key)
    expect(w.p.locator('#project-name')).to_have_value(name)
    assert w.power_off(),'User loads examples de-energized'


def finish_reply(w,check):
    diag=w.finish()
    check('Browser opened exact portable file offline with no HTTP(S) calls or uncaught errors',
          not diag['errors'] and not diag['network'],diag)
    return diag


def run_cli():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('html',type=Path)
    ap.add_argument('--chrome',default=os.environ.get('CHROME_BIN'))
    ap.add_argument('--proof',type=Path,required=True,help='Use a separate folder for proof')
    ap.add_argument('--only',choices=('primary','signed','gaps','mobile','legacy'))
    a=ap.parse_args();a.proof=a.proof.resolve();a.proof.mkdir(parents=True,exist_ok=True)
    html=a.html.resolve()
    report={'artifact':html.name,'sha256':hashlib.sha256(html.read_bytes()).hexdigest(),'checks':[],'contexts':[]}
    def check(text,condition,detail=None):
        result={'check':text,'pass':bool(condition)}
        if detail is not None:result['detail']=detail
        report['checks'].append(result)
        print('PASS' if condition else 'FAIL',text,'' if detail is None else str(detail)[:600],flush=True)
        assert condition,(text,detail)
    try:
        with tempfile.TemporaryDirectory(prefix='galvani29-detached-') as t,sync_playwright() as pw:
            dest=Path(t)/'Open Galvani portable.html'
            shutil.copyfile(html,dest)
            b=pw.chromium.launch(executable_path=a.chrome,headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
            report['browser']=b.version
            print('Artifact',report['sha256'],'Chromium',b.version,flush=True)
            for name,case in [('primary',primary),('signed',signed),('gaps',gaps),('mobile',mobile),('legacy',legacy)]:
                if a.only and name!=a.only:continue
                w=Workbench(b,dest.as_uri(),a.proof,390 if name=='mobile' else 1536,844 if name=='mobile' else 1000)
                try:case(w,check)
                finally:report['contexts'].append(finish_reply(w,check))
            b.close()
    finally:
        (a.proof/'release29-browser-results.json').write_text(json.dumps(report,indent=2)+'\n')
    print(len(report['checks']),'checks passed',flush=True)

class Sweep:
    def __init__(self,w):
        self.w=w
        p=w.p
        p.get_by_role('menubar').get_by_role('menuitem',name='Tools',exact=True).click()
        p.get_by_role('menuitem',name=re.compile(r'^Parameter sweep',re.I)).click()
        self.d=p.locator('#g29-sweep-dialog')
        expect(self.d).to_be_visible()
        self.param=self.d.locator('#g29-parameter')
        self.start=self.d.locator('#g29-start')
        self.stop=self.d.locator('#g29-stop')
        self.count=self.d.locator('#g29-count')
        self.spacing=self.d.locator('#g29-spacing')
        self.cursor=self.d.locator('#g29-cursor')
        self.status=self.d.locator('#g29-status')
        self.result=self.d.locator('#g29-result')
        self.run_button=self.d.get_by_role('button',name=re.compile(r'^Run sweep$',re.I))
        self.csv=self.d.get_by_role('button',name=re.compile('Download CSV',re.I))
        self.svg=self.d.get_by_role('button',name=re.compile('Download SVG',re.I))
        self.json=self.d.get_by_role('button',name=re.compile('Download experiment JSON',re.I))
    def setup(self,target='PS1.voltage',start=12,stop=24,count=13,spacing='linear',traces=('sum-watts',)):
        self.param.select_option(target)
        self.start.fill(str(start));self.stop.fill(str(stop))
        self.count.fill(str(count));self.spacing.select_option(spacing)
        for key in traces:
            c=self.d.locator(f'input[data-trace-key="{key}"]')
            if not c.is_checked():c.press('Space')
            expect(c).to_be_checked()
        for c in self.d.locator('input[data-trace-key]:checked').all():
            if c.get_attribute('data-trace-key') not in traces:c.press('Space')
        assert set(self.d.locator('input[data-trace-key]:checked').evaluate_all('els=>els.map(e=>e.dataset.traceKey)'))==set(traces)
    def run(self):
        self.run_button.click()
        expect(self.run_button).to_be_enabled(timeout=90000)
        expect(self.result).to_be_visible(timeout=90000)
        expect(self.json).to_be_enabled(timeout=90000)
    def close(self):
        self.w.p.keyboard.press('Escape')
        expect(self.d).not_to_be_visible()
    def export(self,button,name):
        p,filename=self.w.record(button,name)
        assert filename.endswith('.'+name.rsplit('.',1)[1]),(name,filename)
        return p
    def results(self,name):
        return json.loads(self.export(self.json,name+'.json').read_text())


def primary(w,check):
    load(w,'ac3-delta','Three-phase unbalanced delta')
    w.shot('Galvani-2.9-Bench')
    before=bench_view(w)
    config0=w.save('delta-before.galvani.json')
    before=bench_view(w)
    sweep=Sweep(w)
    check('Delta defaults to 12–24 V, 13 linear points, signed wattmeter sum without powering the bench',
          sweep.param.input_value()=='PS1.voltage' and float(sweep.start.input_value())==12
          and float(sweep.stop.input_value())==24 and float(sweep.count.input_value())==13
          and sweep.spacing.input_value()=='linear' and
          sweep.d.locator('input[data-trace-key="sum-watts"]').is_checked() and w.power_off())
    sweep.run()
    archive=sweep.results('delta-sweep')
    config=archive['config']
    trace=archive['traces'][0]
    check('Experiment carries fixed simulation provenance, build, UTC, and de-energized base snapshot',
          archive['format']=='project-galvani-sweep' and archive['version']==1 and archive['build']==w.p.locator('.gs-version').inner_text()+'.0'
          and re.fullmatch(r'\d{4}-\d\d-\d\dT.*Z',archive['createdAt']) is not None and
          archive['provenance']=={'kind':'simulated','method':'independent-steady-state-solves',
             'model':'single-frequency-ac-phasor','calibration':'not-applicable-to-simulation',
             'uncertainty':'not-estimated','observations':'fixed-output','replay':'explicit-new-run'}
          and not archive['board'].get('power',False) and config['parameterKey']=='PS1.voltage'
          and config['traceKeys']==['sum-watts'] and trace['unit']=='W')
    points=archive['points']
    check('All 13 exported points independently match V²/R, not interpolation or a normalized copy of one live reading',
          len(points)==13 and
          all(p['x']==12+i and len(p['readings'])==1 and p['readings'][0]['status']=='ok'
              and close_to(p['readings'][0]['value'], p['x']**2*(1/12+1/24+1/48)) for i,p in enumerate(points)))
    check('Experiment preserves the real source at 24 V and includes the actual patch lead list',
          next(p for p in archive['board']['components'] if p['id']=='PS1')['params']['voltage']==24
          and archive['board']['wires']==config0['board']['wires'])
    csv_rows=readcsv(sweep.export(sweep.csv,'delta-sweep.csv'))
    check('CSV has one SI row per sample, 21 W at 12 V and 84 W at 24 V, with matching all-point JSON values',
          len(csv_rows)==13 and all(float(r['parameter_value_si'])==p['x'] and
            close_to(float(r['value_si']),p['readings'][0]['value']) and r['trace_key']=='sum-watts'
            and r['status']=='ok' and r['trace_unit']=='W' and r['parameter_unit']=='V'
            and r['reason']=='' and r['producing_build']==archive['build']
            for r,p in zip(csv_rows,points)))
    root=ET.parse(sweep.export(sweep.svg,'delta-sweep.svg')).getroot()
    svgtext=' '.join(root.itertext())
    check('Chart is standalone searchable SVG with actual W and voltage labels, not a raster file',
          root.tag==SVG+'svg' and root.find('.//'+SVG+'image') is None and
          root.find('.//'+SVG+'path') is not None and 'W' in svgtext and 'V' in svgtext)
    w.shot('Galvani-2.9-Parameter-Sweep')
    expect(sweep.cursor).to_be_visible()
    sweep.cursor.press('Home')
    idx=sweep.cursor.input_value()
    sweep.cursor.press('ArrowRight')
    new=sweep.cursor.input_value()
    check('Sample cursor is keyboard operable without shifting focus back to the bench',
          float(new)==float(idx)+1 and sweep.cursor.evaluate('e=>document.activeElement===e'))
    labels=sweep.d.get_by_text('Sample table',exact=True)
    if labels.count() and labels.first.is_visible():
        if labels.first.evaluate("e=>e.tagName==='SUMMARY' && !e.parentElement.open"):labels.first.click()
    table=sweep.d.locator('#g29-table')
    expect(table).to_be_visible()
    values=table.inner_text()
    check('Readable sample table exposes the real endpoints and quantities', '21' in values and '84' in values)
    w.p.evaluate("""()=>{let a=document.querySelector('#g29-table');if(a)a.scrollIntoView({block:'nearest'})}""")
    w.shot('Galvani-2.9-Sweep-Data')
    sweep.start.fill('24');sweep.stop.fill('12');sweep.run_button.click()
    expect(sweep.status).to_contain_text(re.compile(r'range|increasing|greater|start',re.I))
    expect(sweep.result).to_be_visible()
    fresh=sweep.results('delta-after-invalid-range')
    check('Invalid reversed endpoint range explains failure and does not replace the previous successful run',
          fresh['config']==archive['config'] and fresh['points']==archive['points'])
    sweep.start.fill('12');sweep.stop.fill('24');sweep.count.fill('202');sweep.run_button.click()
    expect(sweep.status).to_contain_text(re.compile(r'201|points',re.I))
    check('Points above the stated cap are rejected, without rerunning or dirtying the bench',
          sweep.results('delta-after-invalid-count')['points']==archive['points'])
    with w.p.expect_file_chooser() as choice:
        sweep.d.get_by_role('button',name='Open experiment…',exact=True).click()
    choice.value.set_files(str(w.proof/'delta-sweep.json'))
    expect(sweep.d.locator('.g29-stale')).to_contain_text(re.compile(r'^Saved experiment',re.I))
    viewed=sweep.results('delta-reopened')
    check('Opening a historical experiment preserves its original run and does not silently rerun',
          viewed==archive)
    with w.p.expect_file_chooser() as choice:
        sweep.d.get_by_role('button',name='Open experiment…',exact=True).click()
    choice.value.set_files({'name':'invalid.galvani-sweep.json','mimeType':'application/json','buffer':b'{"format":"not-a-sweep"}'})
    expect(sweep.status).to_contain_text(re.compile(r'experiment|valid|archive|unsupported',re.I))
    check('Invalid archive reports an error and keeps the previously opened result',
          sweep.results('delta-after-invalid-archive')==archive)
    sweep.close()
    check('Keyboard dismissal restores Tools focus and the exact live project/power/undo/dirty states',
          bench_view(w)==before and w.p.get_by_role('menubar').get_by_role('menuitem',name='Tools',exact=True).evaluate('e=>document.activeElement===e'))
    check('Board JSON before and after the full experiment is identical',w.save('delta-after.galvani.json')==config0)
    w.power()
    assert [w.reading(i) for i in ('WM1','WM2')]==[36,48]
    on=bench_view(w)
    sweep=Sweep(w);sweep.setup(start=12,stop=24,count=5);sweep.run()
    sweep.close()
    check('Sweep on an already energized workbench leaves the 36/48 W live readings and dirty/undo state unchanged',
          [w.reading(i) for i in ('WM1','WM2')]==[36,48] and bench_view(w)==on)


def signed(w,check):
    load(w,'ac3-lowpf','Three-phase low power factor')
    w.reverse()
    before=bench_view(w)
    s=Sweep(w)
    s.setup(count=3,spacing='log',traces=('WM1.P','WM2.P','sum-watts'));s.run()
    data=s.results('signed-low-pf-sweep')
    keys=data['config']['traceKeys']
    check('Reversed low-PF sweep archives the actual ACB setting and three requested traces',
          set(keys)=={'WM1.P','WM2.P','sum-watts'}
          and next(p for p in data['board']['components'] if p['id']=='PS1')['params']['reverseSequence'] is True)
    hit=data['config']['spacing']=='log' and close_to(data['points'][1]['x'],math.sqrt(12*24))
    for p in data['points']:
        x=p['x']; active=x*x*12/(12**2+24**2); reactive=x*x*24/(12**2+24**2)
        expected={'WM1.P':.5*(active-reactive/math.sqrt(3)),
                  'WM2.P':.5*(active+reactive/math.sqrt(3)), 'sum-watts':active}
        hit=hit and all(r['status']=='ok' and close_to(r['value'],expected[key]) for key,r in zip(keys,p['readings']))
    check('Both signed series and their algebraic sum match independent 3-phase R–L equations at all points',hit)
    rows=readcsv(s.export(s.csv,'signed-low-pf-sweep.csv'))
    last={r['trace_key']:float(r['value_si']) for r in rows if r['parameter_value_si']=='24'}
    check('The actual downloaded CSV preserves negative rather than rectified watts',
          close_to(last['WM1.P'],-.7425625842204084) and close_to(last['sum-watts'],9.6),last)
    s.close()
    check('Reversed sweep leaves the live board and its existing dirty state unchanged',bench_view(w)==before)


def gaps(w,check):
    load(w,'ac3-delta','Three-phase unbalanced delta')
    ins=w.inspect('WM2')
    # Leave the current coil and the connected load undisturbed. Removing only
    # V− sensing makes WM2 unresolved over the whole sweep.
    rows=ins.locator('.gp-pin')
    expect(rows).to_have_count(4)
    rows.nth(3).locator('.gp-unplug').click()
    s=Sweep(w)
    s.setup(start=0,stop=24,count=3,traces=('WM1.P','WM2.P','sum-watts'));s.run()
    data=s.results('unresolved-sweep')
    keys=data['config']['traceKeys']
    all_rows=[dict(zip(keys,p['readings'])) for p in data['points']]
    check('A true 0 W is resolved, unlike an unplugged measurement or its sum',
          all_rows[0]['WM1.P']['status']=='ok' and all_rows[0]['WM1.P']['value']==0 and
          all(r['WM1.P']['status']=='ok' and r['WM2.P']['status']!='ok' and
              r['WM2.P']['value'] is None and r['sum-watts']['value'] is None and
              bool(r['WM2.P']['reason']) and bool(r['sum-watts']['reason']) for r in all_rows),all_rows)
    csv_rows=readcsv(s.export(s.csv,'unresolved-sweep.csv'))
    check('CSV emits empty cells and reasons for unresolved points, not spurious 0 W',
          len(csv_rows)==9 and
          all(r['value_si']=='' and r['reason'] and r['status']!='ok' for r in csv_rows if r['trace_key']!='WM1.P') and
          any(r['value_si']=='0' and r['status']=='ok' for r in csv_rows if r['trace_key']=='WM1.P'))
    svg_path=s.export(s.svg,'unresolved-sweep.svg')
    root=ET.parse(svg_path).getroot()
    plotted={g.get('data-trace') for g in root.findall('.//'+SVG+'g') if g.get('data-trace') is not None}
    check('The vector chart plots only the resolved trace rather than drawing fake lines through gaps',
          plotted=={str(keys.index('WM1.P'))},sorted(plotted))
    s.close()


def mobile(w,check):
    load(w,'ac3-delta','Three-phase unbalanced delta')
    s=Sweep(w);s.run()
    width=w.p.evaluate("""()=>{const d=document.querySelector('#g29-sweep-dialog'),r=d.getBoundingClientRect();return{
        outer:innerWidth,doc:document.documentElement.scrollWidth,left:r.left,right:r.right,
        client:d.clientWidth,scroll:d.scrollWidth}}""")
    check('390px narrow browser has no horizontal document or modal overflow after chart rendering',
          width['doc']<=width['outer']+1 and width['left']>=-1 and width['right']<=width['outer']+1
          and width['scroll']<=width['client']+1,width)
    s.csv.scroll_into_view_if_needed()
    s.export(s.csv,'mobile-sweep.csv')
    check('On a narrow screen the actual CSV remains reachable and downloads 13 rows',
          len(readcsv(w.proof/'mobile-sweep.csv'))==13)
    s.close()


if __name__=='__main__':
    run_cli()
