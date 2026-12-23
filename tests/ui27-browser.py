"""Visual and interaction acceptance for Galvani's portable UI."""
import argparse
import os
import re
from pathlib import Path

from playwright.sync_api import sync_playwright, expect

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('file', type=Path)
parser.add_argument('--chrome', default=os.getenv('CHROME_BIN'))
parser.add_argument('--proof', type=Path)
args = parser.parse_args()
path = args.file.resolve()
if args.proof:
    args.proof.mkdir(parents=True, exist_ok=True)

def bench(context):
    page = context.new_page()
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('request', lambda request: network.append(request.url) if request.url.startswith(('http:', 'https:')) else None)
    page.goto(path.as_uri())
    page.locator('.gb-module').first.wait_for()
    page.evaluate('document.fonts.ready')
    return page

def shot(page, suffix):
    if args.proof:
        version=page.locator('.gs-version').inner_text()
        page.screenshot(path=args.proof/f'Galvani-{version}-{suffix}.png', animations='disabled')

def check(message, condition):
    assert condition, message
    print('PASS', message, flush=True)

errors, network = [], []
with sync_playwright() as playwright:
    with playwright.chromium.launch(executable_path=args.chrome, args=['--no-sandbox']) as browser:
        context = browser.new_context(offline=True, viewport={'width':1440,'height':960}, reduced_motion='reduce')
        page = bench(context)
        power = page.locator('#power-toggle')
        power.click()
        expect(page.locator('#quick-reading')).to_have_text('VM1 6 V')
        shot(page, 'Workbench')
        check('Powered fixture still reads 6 V and shows 5 modules', page.locator('.gb-module').count() == 5)
        selects = page.locator('select:visible')
        check('Visible native selects all use the same SVG treatment',
            selects.count() >= 3 and selects.evaluate_all("els=>els.every(e=>getComputedStyle(e).appearance==='none' && getComputedStyle(e).backgroundImage.includes('image/svg+xml'))"))
        d = page.locator('#g24-layout')
        d.focus()
        d.press('End')
        expect(d).to_have_value('free')
        d.press('Home')
        expect(d).to_have_value('rack')
        check('Keyboard selection changes rack to Free bench and back', d.input_value() == 'rack')
        page.locator('#board').focus()
        page.keyboard.press('F10')
        page.keyboard.press('ArrowRight')
        page.keyboard.press('ArrowRight')
        page.keyboard.press('ArrowRight')
        page.keyboard.press('ArrowDown')
        menu = page.locator('#m24-popup')
        expect(menu).to_be_visible()
        shot(page, 'Instruments-menu')
        page.keyboard.press('Escape')
        expect(menu).to_be_hidden()
        check('Command menu opens by keyboard and puts focus back on Escape', page.evaluate("document.activeElement.textContent") == 'Instruments')
        measure = page.locator('#measure-menu summary')
        measure.focus()
        measure.press('Enter')
        expect(page.locator('#measure-menu')).to_have_attribute('open','')
        measure.press('Enter')
        expect(page.locator('#measure-menu')).not_to_have_attribute('open','')
        check('Measure disclosure uses SVG and still toggles natively', measure.locator('svg').count() == 1)
        check('No arrow-character decorations in control text',
            not re.search(r'[▾▼⌄▿˅▸⌃⏷▴▹▰]', '\n'.join(page.locator('select,summary,[aria-haspopup=menu]').all_text_contents())))
        page.emulate_media(forced_colors='active')
        check('Forced colors delegates dropdown decoration back to the platform', d.evaluate("e=>getComputedStyle(e).appearance==='auto' && getComputedStyle(e).backgroundImage==='none'"))
        context.close()

        context = browser.new_context(offline=True, viewport={'width':390,'height':844}, device_scale_factor=2, has_touch=True, is_mobile=True, reduced_motion='reduce')
        page = bench(context)
        shot(page, 'Mobile')
        for width in (320,390,480,768,901,1024,1440):
            page.set_viewport_size({'width':width,'height':844})
            page.locator('#mode-select').select_option('ac')
            page.evaluate("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")
            check(f'{width}px: bench power label is readable and state is on the right', page.evaluate("""
              () => {
                const b=document.querySelector('#power-toggle'), state=document.querySelector('#power-state');
                const text=[...b.childNodes].find(n=>n.nodeType===Node.TEXT_NODE&&n.textContent.trim());
                const range=document.createRange();range.selectNodeContents(text);
                const t=range.getBoundingClientRect(), r=b.getBoundingClientRect(), s=state.getBoundingClientRect();
                return t.left>=r.left-.5 && t.right<=r.right+.5 && s.left>=r.right-.5 && s.right<=innerWidth;
              }
            """))
            check(f'{width}px: AC controls stay inside patchboard toolbar; viewport does not overflow', page.evaluate('''() => {
              const b=document.querySelector('.gs-patch-tools').getBoundingClientRect();
              return ['#g24-layout','#mode-select','#frequency-input','#redo'].every(a=>{
                const r=document.querySelector(a).getBoundingClientRect();
                return r.width>0 && r.left>=b.left-1 && r.right<=b.right+1;
              }) && document.documentElement.scrollWidth <= innerWidth;
            }'''))
        context.close()
        check('Offline with no external requests or uncaught errors', not network and not errors)
