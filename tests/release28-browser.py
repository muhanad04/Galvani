"""Independent acceptance of a detached Galvani 2.8 portable release.

Run: python tests/release28-browser.py portable.html --chrome /path/to/chromium --proof NEW_DIR
No app modules are imported. Comparisons use displayed measurements and actual downloaded files.
"""
import argparse
import cmath
import csv
import hashlib
import io
import json
import math
import os
from pathlib import Path
import re
import shutil
import tempfile
import xml.etree.ElementTree as ET

from playwright.sync_api import expect, sync_playwright
from support import accept_dialogs

NUM = re.compile(r'[-−+]?\d[\d,.]*(?:e[-+]?[0-9]+)?', re.I)
SVG = '{http://www.w3.org/2000/svg}'


def number(text):
    found = NUM.search(text)
    assert found, f'Missing numeric reading: {text!r}'
    return float(found.group().replace('−', '-').replace(',', ''))


def edges(board):
    for w in board['wires']:
        yield tuple((w[side]['id'], w[side]['pin']) for side in ('from', 'to'))


def reaches(start, connections):
    visited, next_nodes = {start}, [start]
    while next_nodes:
        n = next_nodes.pop()
        for a, b in connections:
            p = b if n == a else a if n == b else None
            if p is not None and p not in visited:
                visited.add(p)
                next_nodes.append(p)
    return visited


def meter_lines(board, inst):
    # Current coils are ideal conductors; source terminals are not. Infer how the
    # two visible meter jacks reach phases from the saved fixture, not app logic.
    connections = list(edges(board))
    connections.extend(((p['id'], 'i+'), (p['id'], 'i-')) for p in board['components'] if p['type'] == 'wattmeter')
    phases=[]
    for pin in ['p','n']:
        lines = [k for k in 'abc' if ('PS1',k) in reaches((inst,pin),connections)]
        assert len(lines)==1,(pin,lines)
        phases.append(lines[0])
    assert phases[0]!=phases[1],phases
    return phases


def expected_phase(lines, direction=1):
    a = {'a':0, 'b':-120, 'c':120}
    f=lambda p:cmath.rect(1,math.radians(direction*a[p]))
    return math.degrees(cmath.phase(f(lines[0])-f(lines[1])))


def close_to(actual, predicted, tolerance):
    return math.isclose(actual,predicted,rel_tol=0,abs_tol=tolerance)


def old_motor_file():
    # Explicit 2.x shape prior to wireable supply parameters. The 400 V motor
    # bench's own settings are deliberately different from generic setup defaults.
    return {'format':'project-galvani-board','version':2,'board':{
        'name':'Legacy motor archive','layout':'free','power':False,'mode':'ac','frequency':50,
        'components':[
            {'id':'PS1','type':'three-phase-source','x':320,'y':330,'rotation':0,'params':{}},
            {'id':'M1','type':'induction-motor','x':750,'y':330,'rotation':0,'params':{}},
        ],'wires':[{'id':f'W{i}','from':{'id':'PS1','pin':k},'to':{'id':'M1','pin':k}} for i,k in enumerate('abc',1)],
        'motorRun':{'version':1,'lineV':400,'frequency':60,'poles':4,'connection':'wye',
                    'mode':'slip','loadNm':8,'slipPercent':4},
    }}


class Workbench:
    def __init__(self,browser,uri,proof,width=1536,height=1000):
        self.c=browser.new_context(viewport={'width':width,'height':height},offline=True,
                                   reduced_motion='reduce',accept_downloads=True)
        self.p=self.c.new_page()
        self.p.set_default_timeout(30000)
        self.events={'network':[],'errors':[]}
        self.proof=proof
        self.p.on('pageerror',lambda e:self.events['errors'].append(str(e)))
        self.p.on('request',lambda r:self.events['network'].append(r.url) if r.url.startswith(('http:','https:')) else None)
        accept_dialogs(self.p)
        self.p.goto(uri,wait_until='domcontentloaded',timeout=90000)
        expect(self.p.locator('#power-toggle')).to_be_visible()
    def shot(self,name):
        self.p.evaluate('document.fonts.ready')
        self.p.screenshot(path=self.proof/(name+'.png'),animations='disabled')
    def command(self,menu,name):
        bar=self.p.get_by_role('menubar')
        bar.get_by_role('menuitem',name=menu,exact=True).click()
        return self.p.locator(f'[role=menu]:visible [data-command="{name}"]')
    def select(self,fixture):
        self.p.locator('#exercise-select').select_option(fixture)
    def record(self,button,name):
        with self.p.expect_download(timeout=45000) as ev:
            button.click()
        dest=self.proof/name
        ev.value.save_as(dest)
        return dest,ev.value.suggested_filename
    def save(self,name):
        f,suggested=self.record(self.p.locator('#save-project'),name)
        assert suggested.endswith('.galvani.json'),suggested
        return json.loads(f.read_text())
    def open_file(self,path,expected):
        with self.p.expect_file_chooser() as ev:
            self.p.locator('#open-project').click()
        ev.value.set_files(str(path))
        expect(self.p.locator('#project-name')).to_have_value(expected)
    def power(self):
        self.p.locator('#power-toggle').click()
    def power_off(self):
        return self.p.locator('#power-toggle').get_attribute('aria-pressed')=='false'
    def part(self,id):
        return self.p.locator(f'[data-component-id="{id}"]')
    def inspect(self,id):
        # Let a window that has just closed return focus first, or Enter reopens its menu.
        self.p.evaluate('()=>new Promise(done=>setTimeout(done,0))')
        self.part(id).locator('.gb-handle').first.press('Enter')
        return self.p.locator('#inspector')
    def card(self,id,label):
        return self.p.get_by_role('article',name=f'{id} {label}',exact=True)
    def reading(self,id,label='Wattmeter'):
        card=self.card(id,label)
        digits=number(card.locator('.gp-digits').inner_text())
        unit=card.locator('.gp-read-unit').inner_text().strip()
        assert unit and unit[-1] in ('V','W'),unit
        return digits*{'':1,'m':1e-3,'µ':1e-6,'n':1e-9,'k':1e3,'M':1e6}[unit[:-1]]
    def voltage_phase(self,id):
        text=self.card(id,'Voltmeter').locator('.gp-read-caption').first.inner_text()
        assert 'RMS' in text and '∠' in text,text
        return number(text.split('∠',1)[1])
    def draw(self,name,tex=False):
        self.command('File','schematic').click()
        d=self.p.locator('#g25-drawing')
        expect(d).to_be_visible()
        d.locator('.g25-sheet-image').evaluate('im=>im.decode()')
        path,_=self.record(d.locator('[data-draw-output=svg]'),name+'.svg')
        parsed=ET.parse(path).getroot()
        values=json.loads(parsed.find(SVG+'metadata').text)
        if tex:
            self.record(d.locator('[data-draw-output=tex]'),name+'.tex')
        self.shot(name)
        self.p.keyboard.press('Escape')
        return values, ' '.join(n.text for n in parsed.findall('.//'+SVG+'text') if n.text is not None)
    def reverse(self):
        ins=self.inspect('PS1')
        x=ins.get_by_role('switch',name=re.compile(r'sequence|reverse',re.I))
        expect(x).to_be_visible()
        # Use the keyboard; the hidden input is styled with a switch hit label.
        x.press('Space')
    def note(self,name):
        self.command('Tools','table').click()
        d=self.p.locator('#g24-data-dialog')
        d.get_by_role('button',name='Record readings',exact=True).click()
        pp,_=self.record(d.get_by_role('button',name='Export CSV',exact=True),name)
        self.p.keyboard.press('Escape')
        return list(csv.DictReader(io.StringIO(pp.read_text())))
    def finish(self):
        self.c.close()
        return self.events


def net_groups(meta):
    return {frozenset((t['id'],t['pin']) for t in n['terminals']) for n in meta['nets']}


def one_row(rows, instrument, unit):
    hits = [x for x in rows if x['instrument']==instrument and x['unit']==unit]
    assert len(hits)==1,hits
    return hits[0]


def primary(w, check):
    w.select('ac3-delta')
    assert w.power_off()
    expect(w.p.locator('#project-name')).to_have_value('Three-phase unbalanced delta')
    archive=w.save('delta-24v.galvani.json')
    board=archive['board']
    p=next(p for p in board['components'] if p['id']=='PS1')
    check('Wireable exercise opens off with actual stock 24 V source and three passive values',
          p['type']=='three-phase-source' and p['params']['voltage']==24 and not p['params'].get('reverseSequence',False)
          and sorted(c['params']['resistance'] for c in board['components'] if c['type']=='resistor')==[12,24,48]
          and board['mode']=='ac' and board['frequency']==50 and not board.get('power',False))
    w.command('Tools','table').click()
    expect(w.p.locator('#g24-data-dialog').get_by_role('button',name='Record readings')).to_be_disabled()
    w.p.keyboard.press('Escape')
    check('Unpowered fixture provides no recordable measurements',True)
    w.power()
    readings=[w.reading(i) for i in ('WM1','WM2')]
    total=sum(24**2/c['params']['resistance'] for c in board['components'] if c['type']=='resistor')
    check('Both wattmeters resolve distinct real readings, with independent total V²/R',
          readings==[36,48] and sum(readings)==total==84)
    pins=meter_lines(board,'VM1')
    phase=w.voltage_phase('VM1')
    check('Voltmeter displays 24 V RMS and independently predicted signed ABC phase for its physical binding',
          w.reading('VM1','Voltmeter')==24 and close_to(phase,expected_phase(pins),.15))
    w.shot('Galvani-2.8-Three-Phase-Delta')
    rows=w.note('delta-24v-measurements.csv')
    check('Notebook’s actual downloaded SI CSV retains both watts and the 24 V phasor',
          all(close_to(float(one_row(rows,i,'W')['value_SI']),w,1e-6) for i,w in [('WM1',36),('WM2',48)]) and
          close_to(float(one_row(rows,'VM1','V')['phase_deg']),phase,.15))
    svg, text=w.draw('Galvani-2.8-Three-Phase-Schematic',tex=True)
    groups=net_groups(svg)
    wire_groups=list(edges(board))
    all_pins={end for pair in wire_groups for end in pair}
    expected={frozenset(reaches(pin,wire_groups)) for pin in all_pins}
    phase_src=svg['threePhaseSources'][0]
    check('Downloaded drawing describes the physical pin partitions, not a raster capture or an assumed motor',
          expected==groups and phase_src['sequence']=='ABC' and phase_src['lineLineRms']==24 and
          phase_src['frequencyHz']==50 and phase_src['basis']=='patchboard' and
          '24 V' in text and 'ABC' in text and 'motorRun' not in svg)
    tex=(w.proof/'Galvani-2.8-Three-Phase-Schematic.tex').read_text()
    tex_nets={frozenset(tuple(t.strip().split(':',1)) for t in line.split(' = ',1)[1].split(','))
              for line in tex.splitlines() if line.startswith('% net ')}
    check('Actual editable TeX matches the pin partitions and keeps 24 V RMS, ABC and 50 Hz',
          tex_nets==groups and '24 V L-L RMS; ABC; 50 Hz' in tex)
    w.reverse()
    expected_acb=expected_phase(pins,-1)
    check('Switching ABC to ACB reverses measured voltage phase and preserves resistive watts',
          close_to(w.voltage_phase('VM1'),expected_acb,.15) and w.reading('VM1','Voltmeter')==24
          and [w.reading(i) for i in ('WM1','WM2')]==[36,48])
    acb,_=w.draw('delta-acb')
    check('Reversed sequence is visible in newly generated SVG and leaves all physical patch nets untouched',
          acb['threePhaseSources'][0]['sequence']=='ACB' and net_groups(acb)==groups)
    field=w.inspect('RAB').get_by_label('Resistance',exact=True)
    field.fill('24');field.press('Enter')
    check('Live resistance edit changes two independent wattmeters rather than a fixture preset',
          [w.reading(i) for i in ('WM1','WM2')]==[24,36])
    end=w.save('delta-updated.galvani.json')['board']
    check('24 V source, sequence and resistance survive bench save without persisted power',
          not end.get('power',False) and next(p for p in end['components'] if p['id']=='PS1')['params']=={'voltage':24,'reverseSequence':True}
          and next(p for p in end['components'] if p['id']=='RAB')['params']['resistance']==24
          and list(edges(end))==wire_groups)
    w.power()
    check('Switching off hides live wattage rather than showing the last number',
          w.power_off() and not NUM.search(w.card('WM1','Wattmeter').locator('.gp-digits').inner_text()))
    return end


def csv_signed(w,check):
    w.select('ac3-lowpf')
    expect(w.p.locator('#project-name')).to_have_value('Three-phase low power factor')
    assert w.power_off();w.power()
    initial=[w.reading(i) for i in ('WM1','WM2')]
    check('Low-power-factor exercise shows one genuinely negative meter and sums to positive active power',
          close_to(initial[0],10.3425626,.015) and close_to(initial[1],-.7425626,.002)
          and close_to(sum(initial),9.6,.015))
    rows=w.note('low-pf-measurements.csv')
    check('Downloaded CSV retains the signed negative instrument reading',
          close_to(float(one_row(rows,'WM2','W')['value_SI']),-.7425626,.003))
    w.reverse()
    switched=[w.reading(i) for i in ('WM1','WM2')]
    check('Changing sequence swaps the signed low-PF meter readings while their sum stays fixed',
          all(close_to(a,b,.015) for a,b in zip(switched,reversed(initial))))
    w.shot('Galvani-2.8-Signed-Watts')


def legacy(w,check):
    file=w.proof/'legacy-motor-2x.galvani.json'
    sample=old_motor_file()
    file.write_text(json.dumps(sample,indent=2)+'\n')
    w.open_file(file,'Legacy motor archive')
    check('Pre-2.8 2-module motor file opens with physical leads intact and power off',
          w.power_off() and w.p.locator('.gb-wire').count()==3 and w.p.locator('.gb-module').count()==2)
    w.power()
    w.command('Instruments','motor').click()
    d=w.p.locator('#g22-motor-dialog')
    expect(d).to_be_visible()
    expect(d.locator('input[name=lineV]')).to_have_value('400')
    expect(d.locator('input[name=frequency]')).to_have_value('60')
    expect(d.locator('select[name=mode]')).to_have_value('slip')
    rd=d.locator('.motor22-readouts')
    def value(label):
        return number(rd.get_by_text(label,exact=True).locator('..').locator('dd').last.inner_text())
    check('Restored legacy motor settings still produce the independent 60 Hz, 4-pole, 4% slip speed',
          value('Rotor speed')==1728 and value('Line current')>0 and d.locator('.motor22-point').count()==1)
    w.record(d.locator('[data-motor-csv]'),'legacy-motor-curve.csv')
    w.shot('Galvani-2.8-Legacy-Motor')
    w.p.keyboard.press('Escape')
    archived=w.save('legacy-motor-roundtrip.galvani.json')
    check('Existing motor model settings and the three A/A B/B C/C patched leads are preserved by Save',
          archived['board']['motorRun']==sample['board']['motorRun'] and
          not archived['board'].get('power',False) and list(edges(archived['board']))==list(edges(sample['board'])))
    meta,text=w.draw('legacy-motor-schematic',tex=True)
    check('The dedicated motor drawing still reports its own 400 V/60 Hz model rather than the patchboard 24 V source',
          meta['motorRun']==sample['board']['motorRun'] and '400 V' in text and '60 Hz' in text)
    return archived['board']


def replay(w,check):
    w.open_file(w.proof/'delta-updated.galvani.json','Three-phase unbalanced delta')
    check('A newly saved 2.8 bench opens power-off in a fresh browser context',
          w.power_off() and w.p.locator('.gb-module').count()>=7)
    w.power()
    check('Reopened 24 V bench repeats the changed 24+36 W and reversed phase after explicit power-on',
          [w.reading(i) for i in ('WM1','WM2')]==[24,36]
          and close_to(w.voltage_phase('VM1'),expected_phase(meter_lines(json.loads((w.proof/'delta-updated.galvani.json').read_text())['board'],'VM1'),-1),.15))
    # Prove the meter follows manually patched sockets, not the lab's pre-wired ID.
    old_leads=w.p.locator('.gb-wire').count()
    ins=w.inspect('VM1')
    ins.locator('.gp-pin').first.locator('.gp-unplug').click()
    check('Unplugged voltmeter terminal no longer displays a resolved phase or voltage',
          w.p.locator('.gb-wire').count()==old_leads-1 and
          not NUM.search(w.card('VM1','Voltmeter').locator('.gp-digits').inner_text()))
    w.part('VM1').locator('[data-pin="p"]').click()
    w.part('PS1').locator('[data-pin="b"]').click()
    check('Real lead from VM1+ to B restores voltage and measures the new B−C pairing',
          w.p.locator('.gb-wire').count()==old_leads and w.reading('VM1','Voltmeter')==24 and
          close_to(w.voltage_phase('VM1'),expected_phase(('b','c'),-1),.15))
    voltage=w.inspect('PS1').get_by_label('Line-to-line RMS voltage',exact=True)
    voltage.fill('12');voltage.press('Enter')
    check('Halving the bench voltage quarters measured power on the same patched board',
          w.reading('VM1','Voltmeter')==12 and [w.reading(i) for i in ('WM1','WM2')]==[6,9])


if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('html',type=Path)
    ap.add_argument('--chrome',default=os.environ.get('CHROME_BIN'))
    ap.add_argument('--proof',type=Path,required=True)
    ap.add_argument('--only',choices=('primary','signed','legacy'))
    a=ap.parse_args();a.proof=a.proof.resolve();a.proof.mkdir(parents=True,exist_ok=True)
    source=a.html.resolve()
    digest=hashlib.sha256(source.read_bytes()).hexdigest()
    summary={'artifact':source.name,'sha256':digest,'checks':[],'contexts':[]}
    def check(desc,ok):
        summary['checks'].append([desc,bool(ok)])
        print('PASS' if ok else 'FAIL',desc,flush=True)
        assert ok,desc
    try:
        with tempfile.TemporaryDirectory(prefix='galvani28-detached-') as t,sync_playwright() as pw:
            temp=Path(t)/'Portable Galvani.html'
            shutil.copyfile(source,temp)
            b=pw.chromium.launch(executable_path=a.chrome,headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
            summary['browser']=b.version
            print('Artifact',digest,'Chromium',b.version,flush=True)
            for key,case in [('primary',primary),('primary',replay),('signed',csv_signed),('legacy',legacy)]:
                if a.only and a.only!=key:
                    continue
                w=Workbench(b,temp.as_uri(),a.proof)
                try:
                    case(w,check)
                finally:
                    diag=w.finish();summary['contexts'].append(diag)
                check(f'{case.__name__}: native offline entry has no HTTP(S) requests or uncaught errors',
                      not diag['network'] and not diag['errors'])
            b.close()
    finally:
        (a.proof/'release28-browser-results.json').write_text(json.dumps(summary,indent=2)+'\n')
    print(len(summary['checks']),'checks passed',flush=True)
