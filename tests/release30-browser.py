"""Detached Galvani 3.1 browser acceptance, with a like-for-like 2.9 comparison.

    python tests/release30-browser.py Open_Galvani.html \
        --reference /path/to/Open_Galvani_2.9_interface_copy.html \
        --chrome /path/to/chromium --proof /new/proof/directory

Only the rendered application, native downloads and the official 2.9 release
are used for comparison. No Galvani source modules are imported by this test.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import runpy
import shutil
import tempfile
import xml.etree.ElementTree as ET

from playwright.sync_api import expect, sync_playwright

legacy = runpy.run_path(str(Path(__file__).with_name('release29-browser.py')))
Workbench, Sweep = legacy['Workbench'], legacy['Sweep']
load, bench_view, close_to, readcsv = (legacy[k] for k in ('load', 'bench_view', 'close_to', 'readcsv'))
svg_ns = legacy['SVG']
REFERENCE_SHA = '11972fa2fdcaea737d55250450689d8af1d61a3ca00ce53c3714a336ed93d7ed'
REJECTED = 'Vary one setting on a bench copy. The copy runs with power on. The live bench stays unchanged.'


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def normalize(text):
    return ' '.join(text.split())


def open_modal(w, menu, command, selector):
    w.command(menu, command).click()
    d = w.p.locator(selector)
    expect(d).to_be_visible()
    return d


def close_modal(w, d):
    w.p.keyboard.press('Escape')
    expect(d).not_to_be_visible()


def title_metrics(d):
    return d.locator('header').first.evaluate('''h=>{
        const t=h.querySelector('h2'), g=h.nextElementSibling;
        return {text:h.innerText.replace(/\\s+/g,' ').trim(),
          subtitle:[...h.querySelectorAll('p, small')].filter(e=>e.getClientRects().length).length,
          height:h.getBoundingClientRect().height,
          gap:g.getBoundingClientRect().top-h.getBoundingClientRect().bottom,
          focus:document.activeElement===t};
    }''')


def check_sweep_title(d, check, label):
    m = title_metrics(d)
    check(f'{label}: rendered header is title + Close, with no subtitle or spacer row',
          m['text'] == 'Parameter sweep Close' and m['subtitle'] == 0 and m['gap'] <= 2 and m['height'] <= 86, m)
    return m


def choose_experiment(w, s, source):
    with w.p.expect_file_chooser() as choice:
        s.d.locator('.g29-result-head button').click()
    choice.value.set_files(source)


def sweep_case(w, check, kind, reference_archive=None, packaged_archive=None):
    candidate = kind == '3.1'
    load(w, 'ac3-delta', 'Three-phase unbalanced delta')
    before = w.save(f'{kind}-bench-before.galvani.json')
    before_state = bench_view(w)
    if candidate:
        check('Workbench chrome shows Galvani 3.1', normalize(w.p.locator('.gs-version').inner_text()) == '3.1')
        w.shot('Galvani-3.1-Bench')
    s = Sweep(w)
    m = check_sweep_title(s.d, check, 'Desktop') if candidate else title_metrics(s.d)
    if not candidate:
        check('Exact 2.9 baseline renders the wording from the user’s screenshot', REJECTED in m['text'], m)
    check(f'{kind}: opening without a run shows empty state and editable defaults; no output history leaks between contexts',
          s.d.locator('.g29-empty').is_visible() and not s.result.is_visible() and s.run_button.is_enabled()
          and s.start.input_value() == '12' and s.stop.input_value() == '24' and s.count.input_value() == '13'
          and s.param.input_value() == 'PS1.voltage')
    w.shot('Galvani-3.1-Sweep-Setup' if candidate else 'Galvani-2.9-Sweep-Setup')

    s.run()
    stage = s.d.locator('.g29-stage svg')
    expect(stage).to_be_visible()
    chart_title = s.d.locator('.g29-stage svg > title').text_content()
    chart_text_nodes = stage.locator('text').all_text_contents()
    if candidate:
        check('In-app graph has an accessible name but no second printed Parameter sweep title',
              'sweep' in chart_title.lower() and not any(re.fullmatch(r'\s*Parameter sweep\s*', a, re.I) for a in chart_text_nodes), chart_title)
    s.cursor.press('Home')
    for _ in range(6):
        s.cursor.press('ArrowRight')
    sample = s.d.locator('#g29-sample')
    check(f'{kind}: keyboard reaches a real sample at 18 V / 47.25 W',
          normalize(s.cursor.get_attribute('aria-valuetext')).find('18 V') >= 0 and '47.25 W' in sample.inner_text(),
          normalize(sample.inner_text()))
    sample.click()
    w.shot('Galvani-3.1-Parameter-Sweep' if candidate else 'Galvani-2.9-Parameter-Sweep')
    archived = s.results(kind+'-experiment')
    check(f'{kind}: exported archive identifies its producing build', archived['build'] == kind+'.0')
    points = archived['points']
    check(f'{kind}: all 13 archive readings match the independent V² times delta conductance calculation',
          len(points) == 13 and all(row['x'] == i and row['readings'][0]['status'] == 'ok' and
                                     close_to(row['readings'][0]['value'], i*i*(1/12+1/24+1/48))
                                     for i, row in enumerate(points, 12)), [points[i]['readings'][0]['value'] for i in (0, 6, -1)])
    csv_rows = readcsv(s.export(s.csv, f'{kind}-experiment.csv'))
    check(f'{kind}: native CSV preserves SI units, complete sample rows and solve status',
          len(csv_rows) == 13 and all(float(row['parameter_value_si']) == p['x'] and
                                     close_to(float(row['value_si']), p['readings'][0]['value']) and
                                     row['trace_unit'] == 'W' and row['parameter_unit'] == 'V' and row['status'] == 'ok'
                                     for row, p in zip(csv_rows, points)))
    exported = ET.parse(s.export(s.svg, f'{kind}-plot.svg')).getroot()
    texts = ' '.join(exported.itertext())
    check(f'{kind}: standalone SVG retains a chart title, units and vector paths',
          exported.tag == svg_ns+'svg' and 'Parameter sweep' in texts and 'W' in texts and 'V' in texts and
          exported.find('.//'+svg_ns+'path') is not None and exported.find('.//'+svg_ns+'image') is None)
    s.d.locator('details summary').click()
    expect(s.d.locator('#g29-table tbody tr')).to_have_count(13)
    check(f'{kind}: accessible sample table shows 47.25 W without parsing the graph', '47.25' in s.d.locator('#g29-table').inner_text())
    s.d.locator('details summary').click()

    s.start.fill('24'); s.stop.fill('12'); s.run_button.click()
    expect(s.stop).to_be_focused()
    expect(s.stop).to_have_attribute('aria-invalid', 'true')
    if candidate:
        expect(s.stop).to_have_attribute('aria-describedby', re.compile(r'\bg29-status\b'))
    check(f'{kind}: an invalid range retains both entered values and names the correction at the focused field',
          s.start.input_value() == '24' and s.stop.input_value() == '12' and bool(re.search(r'stop.+greater.+start', s.status.inner_text(), re.I)),
          s.status.inner_text())
    if candidate:
        w.shot('Galvani-3.1-Sweep-Range-Error')
    check(f'{kind}: invalid inputs do not replace or mutate the last result', s.results(kind+'-post-error') == archived)

    source = reference_archive if candidate else w.proof/(kind+'-experiment.json')
    choose_experiment(w, s, str(source))
    saved = s.d.locator('.g29-stale')
    expect(saved).to_be_visible()
    expect(s.status).to_have_text('' if candidate else re.compile(r'Saved experiment opened', re.I))
    check(f'{kind}: opening an experiment preserves its original numbers and producing build without a fresh run',
          s.results(kind+'-opened') == json.loads(source.read_text()))
    if candidate:
        w.shot('Galvani-3.1-Saved-Experiment')
    choose_experiment(w, s, {'name':'invalid.galvani-sweep.json', 'mimeType':'application/json', 'buffer':b'{"format":"not-a-sweep"}'})
    expect(s.status).to_contain_text(re.compile(r'experiment|valid|archive|unsupported', re.I))
    check(f'{kind}: invalid experiment file leaves the open valid experiment intact',
          s.results(kind+'-post-invalid-archive') == json.loads(source.read_text()))
    if candidate and packaged_archive is not None:
        choose_experiment(w, s, str(packaged_archive))
        expect(s.status).to_have_text('')
        original = json.loads(packaged_archive.read_text())
        reexported = s.results('3.1-opened-official-2.9-experiment')
        check('Original 2.9 packaged example retains all three traces, metadata and its 2.9.0 producing build in 3.1',
              reexported == original and reexported['build'] == '2.9.0' and len(reexported['traces']) == 3)
    s.close()
    expect(w.p.get_by_role('menubar').get_by_role('menuitem', name='Tools', exact=True)).to_be_focused()
    after = w.save(f'{kind}-bench-after.galvani.json')
    check(f'{kind}: Sweep never energizes, dirties, rewires, renames or changes history on the open bench', before == after and bench_view(w) == before_state)
    return {'title':m, 'bench':before, 'board':archived['board'], 'config':archived['config'], 'points':points}


def round_trips(w, check, reference_board):
    load(w, 'ac3-delta', 'Three-phase unbalanced delta')
    d = open_modal(w, 'Tools', 'table', '#g24-data-dialog')
    record = d.locator('[data-record-readings]')
    expect(record).to_be_disabled()
    visible = normalize(d.inner_text())
    check('Data table explains why readings are unavailable before power on', bool(re.search(r'power|energiz', visible, re.I)), visible)
    close_modal(w, d)
    w.open_file(reference_board, 'Three-phase unbalanced delta')
    check('Opening the exact 2.9 board preserves its 14 leads and starts power off', w.power_off() and w.p.locator('.gb-wire').count() == 14)
    w.power()
    check('Instruments provide actual live readings after old-board import: VM1 24 V, WM1 36 W, WM2 48 W',
          w.reading('VM1', 'Voltmeter') == 24 and [w.reading(v) for v in ('WM1','WM2')] == [36,48])
    w.shot('Galvani-3.1-Live-Bench')
    d = open_modal(w, 'Tools', 'table', '#g24-data-dialog')
    d.locator('[data-record-readings]').click()
    t = d.locator('table').first
    expect(t).to_be_visible()
    check('Recorded notebook rows retain signed active power and units', all(x in t.inner_text() for x in ('36', '48', 'W')))
    w.shot('Galvani-3.1-Data-Table')
    close_modal(w, d)
    d = open_modal(w, 'File', 'schematic', '#g25-drawing')
    d.locator('.g25-sheet-image').evaluate('im=>im.decode()')
    svgfile, filename = w.record(d.locator('[data-draw-output=svg]'), '3.1-circuit.svg')
    root = ET.parse(svgfile).getroot()
    check('Drawing preview decodes, native SVG has machine-readable circuit metadata and correct voltage notation',
          root.find(svg_ns+'metadata') is not None and filename.endswith('.svg') and
          all(token in ' '.join(root.itertext()) for token in ('24 V','ABC')))
    w.shot('Galvani-3.1-Circuit-Drawing')
    close_modal(w, d)


def mobile(browser, uri, proof, check, width):
    c = browser.new_context(viewport={'width':width, 'height':844}, is_mobile=True, has_touch=True, offline=True, reduced_motion='reduce')
    p = c.new_page()
    errors = []; p.on('pageerror', lambda e:errors.append(str(e)))
    try:
        p.goto(uri, wait_until='domcontentloaded', timeout=90000)
        expect(p.locator('#power-toggle')).to_be_visible()
        p.locator('#exercise-select').select_option('ac3-delta')
        tools = p.get_by_role('menubar').get_by_role('menuitem', name='Tools', exact=True)
        tools.tap(); p.locator('[role=menu]:visible [data-command=parameter-sweep]').tap()
        d = p.locator('#g29-sweep-dialog'); expect(d).to_be_visible()
        check_sweep_title(d, check, f'{width}px touch')
        p.evaluate('document.fonts.ready')
        p.screenshot(path=proof/f'Galvani-3.1-Sweep-Mobile-{width}.png', animations='disabled')
        d.get_by_role('button', name='Run sweep', exact=True).tap()
        expect(d.locator('#g29-result')).to_be_visible(timeout=90000)
        dims = d.evaluate('''d=>{const r=d.getBoundingClientRect(),s=d.querySelector('.g29-stage');
            const g=s.getBoundingClientRect(), top=Math.max(r.top,g.top), bottom=Math.min(r.bottom,g.bottom);
            return {left:r.left,right:r.right,screen:innerWidth,document:document.documentElement.scrollWidth,
              panel:d.scrollWidth,client:d.clientWidth,chart:s.scrollWidth,chartViewport:s.clientWidth,
              scrollTop:d.scrollTop, chartVisible:Math.max(0,bottom-top), chartHeight:g.height};}''')
        check(f'{width}px touch: no sideways document/modal overflow; any chart overflow is contained',
              dims['left'] >= -1 and dims['right'] <= dims['screen']+1 and dims['document'] <= dims['screen']+1 and
              dims['panel'] <= dims['client']+1 and dims['chartViewport'] <= dims['client'], dims)
        check(f'{width}px touch: running a sweep reveals its graph without a swipe',
              dims['scrollTop'] > 200 and dims['chartHeight'] > 100 and dims['chartVisible'] >= min(dims['chartHeight'] - 1, 150), dims)
        p.screenshot(path=proof/f'Galvani-3.1-Sweep-Result-Mobile-{width}.png', animations='disabled')
        d.get_by_role('button', name='Close parameter sweep', exact=True).tap()
        expect(d).not_to_be_visible()
        check(f'{width}px touch: native Run and Close controls work with no uncaught error', not errors, errors)
    finally:
        c.close()


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('html',type=Path); p.add_argument('--reference',type=Path,required=True)
    p.add_argument('--legacy-experiment',type=Path,help='Official packaged 2.9 delta-power experiment JSON')
    p.add_argument('--reference-proof',type=Path,help='Reuse previously measured 2.9 results from this test after a candidate-only change')
    p.add_argument('--proof',type=Path,required=True); p.add_argument('--chrome',default=os.environ.get('CHROME_BIN'))
    a=p.parse_args(); proof=a.proof.resolve(); proof.mkdir(parents=True, exist_ok=True)
    packaged = a.legacy_experiment
    if packaged is None:
        inferred = a.reference.resolve().parents[1]/'examples/parameter-sweep/delta-power.galvani-sweep.json'
        if inferred.is_file(): packaged=inferred
    elif not packaged.is_file(): p.error(f'No experiment at {packaged}')
    report={'artifact':a.html.name,'sha256':sha(a.html),'reference_sha256':sha(a.reference),'checks':[]}
    def check(name, outcome, detail=None):
        result={'name':name,'pass':bool(outcome)}
        if detail is not None: result['detail']=detail
        report['checks'].append(result)
        print('PASS' if outcome else 'FAIL', name, '' if detail is None else str(detail)[:480], flush=True)
        assert outcome, (name,detail)
    def surface(b, uri, job):
        w=Workbench(b,uri,proof)
        try: return job(w)
        finally:
            issues=w.finish()
            check('Detached room makes no HTTP(S) requests and raises no uncaught Javascript exceptions', not issues['errors'] and not issues['network'], issues)
    try:
        check('Reference is the official 2.9 interface revision used in the user screenshot', report['reference_sha256']==REFERENCE_SHA)
        with tempfile.TemporaryDirectory(prefix='galvani30-detached-') as t, sync_playwright() as pw:
            t = Path(t); before=t/'Original Galvani.html'; after=t/'Galvani 3.1.html'
            shutil.copyfile(a.reference, before); shutil.copyfile(a.html, after)
            b = pw.chromium.launch(executable_path=a.chrome, headless=True, args=['--no-sandbox','--disable-dev-shm-usage'])
            report['browser']=b.version
            if a.reference_proof:
                reuse=a.reference_proof.resolve()
                prior=json.loads((reuse/'release30-browser-results.json').read_text())
                old_title=next(entry['detail'] for entry in prior['checks'] if entry['name'].startswith('Exact 2.9 baseline'))
                check('Reused exact 2.9 browser evidence after a 3.1-only change',
                      prior['reference_sha256']==REFERENCE_SHA and all(e['pass'] for e in prior['checks'] if e['name'].startswith(('2.9:', 'Exact 2.9 baseline')))
                      and any(e['name'].startswith('2.9: Sweep never energizes') for e in prior['checks']))
                for f in ('2.9-bench-before.galvani.json','2.9-experiment.json','Galvani-2.9-Parameter-Sweep.png','Galvani-2.9-Sweep-Setup.png'):
                    shutil.copyfile(reuse/f,proof/f)
                old={'title':old_title, 'bench':json.loads((proof/'2.9-bench-before.galvani.json').read_text())}
                old.update({k:v for k,v in json.loads((proof/'2.9-experiment.json').read_text()).items() if k in ['board','config','points']})
            else:
                old=surface(b, before.as_uri(), lambda w:sweep_case(w, check, '2.9'))
            new=surface(b, after.as_uri(), lambda w:sweep_case(w, check, '3.1', proof/'2.9-experiment.json', packaged))
            check('Same released 2.9 configuration, full board, and bit-for-bit JSON readings in 3.1',
                  all(old[key]==new[key] for key in ('bench','board','config','points')))
            check('3.1 removes the subtitle row rather than reserving its vertical space',
                  old['title']['height']-new['title']['height']>=9,
                  {'before_px':old['title']['height'],'after_px':new['title']['height']})
            surface(b, after.as_uri(), lambda w:round_trips(w, check, proof/'2.9-bench-before.galvani.json'))
            for width in (390,320): mobile(b,after.as_uri(),proof,check,width)
            b.close()
    finally:
        (proof/'release30-browser-results.json').write_text(json.dumps(report,indent=2)+'\n')
    print(len(report['checks']), 'checks passed', flush=True)


if __name__=='__main__':
    main()
