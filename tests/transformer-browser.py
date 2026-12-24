"""Transformer benches in the built app: readings, polarity, drawing and phone layout.

    python tests/transformer-browser.py Open_Galvani.html --chrome PATH [--proof DIR]
"""
import argparse
from pathlib import Path

from playwright.sync_api import sync_playwright
from support import accept_dialogs

ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
ap.add_argument('html', type=Path)
ap.add_argument('--chrome')
ap.add_argument('--proof', type=Path)
a = ap.parse_args()
failed = []


def check(label, ok, detail=''):
    print('PASS' if ok else 'FAIL', label, detail if not ok else '', flush=True)
    if not ok:
        failed.append(label)


with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=a.chrome)
    errors = []

    def bench(name, width=1440, height=900):
        p = b.new_page(viewport={'width': width, 'height': height}, accept_downloads=True)
        p.set_default_timeout(8000)
        accept_dialogs(p)
        p.on('pageerror', lambda e: errors.append(str(e)))
        p.goto(a.html.resolve().as_uri())
        p.select_option('#exercise-select', name)
        p.click('#power-toggle')
        return p

    def shot(p, name):
        if a.proof:
            a.proof.mkdir(parents=True, exist_ok=True)
            p.screenshot(path=a.proof / (name + '.png'))

    quick = lambda p: p.locator('#quick-reading').inner_text()
    p = bench('xfmr-ratio')
    check('ratio bench reads 240 V and 119.4 V', quick(p) == 'VM1 240 V RMS · VM2 119.4 V RMS', quick(p))
    p.locator('[data-component-id=T1] .gb-handle').click()
    ratio = p.get_by_label('Turns ratio, primary to secondary')
    ratio.fill('0.5')
    ratio.press('Enter')
    check('changing the ratio makes it a step-up unit on the face and the meter',
          '1 : 2' in p.locator('[data-component-id=T1] .gb-face').inner_text() and 'VM2 477' in quick(p), quick(p))
    check('the ratio unit stays on one line', p.locator('#inspector .gp-unit').first.bounding_box()['height'] < 24)
    p.get_by_label('Magnetizing inductance').fill('500m')
    p.get_by_label('Magnetizing inductance').press('Enter')
    check('inductance accepts a prefix', p.get_by_label('Magnetizing inductance').input_value() == '0.5')
    check('winding sockets are named for assistive technology',
          p.get_by_role('button', name='T1 H1 socket (primary, dotted end)').count() == 1)
    shot(p, 'inspector')

    p = bench('xfmr-polarity')
    before = quick(p)
    for lead in p.locator('.gb-wire-hit[aria-label*="T1 X"]').all()[::-1]:
        lead.press('Delete')
    for start, end in (('T1 H1', 'T1 X2'), ('T1 X1', 'VM1 +')):
        for socket in (start, end):
            p.get_by_role('button', name=socket + ' socket').first.press('Enter')
    check('re-patching the secondary turns the difference into the sum',
          before == 'VM1 120.6 V RMS' and quick(p) == 'VM1 359.4 V RMS', (before, quick(p)))

    p = bench('xfmr-load')
    shot(p, 'bench')
    p.locator('[data-component-id=S1] [data-field=closed]').click()
    check('opening the switch removes the load', 'VM1 119.4 V' in quick(p) and 'AM1 0 A' in quick(p), quick(p))
    p.click('#m24-file')
    p.click('[data-command=schematic]')
    d = p.locator('#g25-drawing')
    for kind, needle in (('svg', 'data-part="T1"'), ('tex', 'T1')):
        with p.expect_download() as got:
            d.locator(f'[data-draw-output={kind}]').click()
        check(kind + ' export contains the transformer', needle in Path(got.value.path()).read_text(encoding='utf-8'))
    shot(p, 'drawing')
    p.keyboard.press('Escape')
    p.select_option('#mode-select', 'dc')
    p.click('#m24-tools')
    p.click('[data-command=inspect]')
    check('the wiring inspector warns about DC', 'passes no DC' in p.locator('dialog[open]').inner_text())

    for width in (320, 390):
        q = bench('xfmr-open', width, 800)
        face = q.locator('[data-component-id=T1]').evaluate("""e=>{const f=e.querySelector('.gb-xfmr').getBoundingClientRect(),m=e.getBoundingClientRect(),
          top=Math.min(...[...e.querySelectorAll('.gb-jack')].map(j=>j.getBoundingClientRect().top));return f.left>=m.left&&f.right<=m.right&&f.bottom<=top+1}""")
        check(f'{width}px: the faceplate fits and clears its sockets', face and q.evaluate('document.documentElement.scrollWidth<=innerWidth+1'))
        q.close()
    p = bench('xfmr-open')
    p.select_option('#g24-layout', 'free')
    p.wait_for_timeout(200)
    check('the free bench keeps the readings', 'WM1 12.15 W' in quick(p), quick(p))
    shot(p, 'free-bench')
    check('no page errors', not errors, errors)
    b.close()
print(f'{len(failed)} failed' if failed else 'All transformer checks passed.')
raise SystemExit(bool(failed))
