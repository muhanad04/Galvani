"""Everyday handling in the built app: questions, menus, shortcuts and file drops.

    python tests/workbench32-browser.py Open_Galvani.html --chrome PATH [--proof DIR]
"""
import argparse
import json
from pathlib import Path

from playwright.sync_api import sync_playwright

ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
ap.add_argument('html', type=Path)
ap.add_argument('--chrome', '--firefox', dest='executable')
ap.add_argument('--browser', default='chromium', choices=['chromium', 'firefox'])
ap.add_argument('--proof', type=Path)
a = ap.parse_args()
failed = []


def check(label, ok, detail=''):
    print('PASS' if ok else 'FAIL', label, detail if not ok else '', flush=True)
    if not ok:
        failed.append(label)


with sync_playwright() as pw:
    b = getattr(pw, a.browser).launch(executable_path=a.executable)
    errors, native = [], []

    def bench(**options):
        page = b.new_page(viewport=options.pop('viewport', {'width': 1440, 'height': 900}), **options)
        page.set_default_timeout(8000)
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('dialog', lambda d: (native.append(d.type), d.accept()))
        page.goto(a.html.resolve().as_uri())
        page.locator('.gb-module').first.wait_for()
        return page

    def ids(p):
        return p.locator('.gb-module').evaluate_all('xs=>xs.map(x=>x.dataset.componentId).sort()')

    def leads(p):
        return p.locator('.gb-wire-hit').count()

    def command(p, name):
        p.locator(f'[data-board-command="{name}"]').click()

    p = bench()
    box = p.locator('#ask-dialog')
    name = p.locator('#project-name')
    handle = lambda id: p.locator(f'[data-component-id="{id}"] .gb-handle')

    # Editing must not move the board, and must be visible.
    before = p.locator('#board').bounding_box()
    title = p.title()
    p.locator('#palette [data-kind=resistor] .gv-palette-add').click()
    check('first edit leaves the board exactly where it was', p.locator('#board').bounding_box() == before, (before, p.locator('#board').bounding_box()))
    check('an edited bench is marked by its name and in the tab title',
          p.locator('#bench-edited').is_visible() and p.title() == '• ' + title and p.locator('#g26-draft-note').is_visible())

    # Replacing an edited bench.
    p.click('#new-project')
    check('New asks in the app and names the bench', box.is_visible() and 'DC voltage divider' in box.inner_text())
    if a.proof:
        a.proof.mkdir(parents=True, exist_ok=True)
        p.screenshot(path=a.proof / 'question.png')
    p.keyboard.press('Escape')
    check('Escape keeps the bench', not box.is_visible() and len(ids(p)) == 6)
    p.select_option('#exercise-select', 'rc')
    box.get_by_role('button', name='Cancel').click()
    check('Cancel keeps the bench when loading an example', len(ids(p)) == 6 and name.input_value() == 'DC voltage divider')
    with p.expect_download() as saved:
        p.select_option('#exercise-select', 'rc')
        box.get_by_role('button', name='Save and continue').click()
    file = Path(saved.value.path())
    check('Save and continue downloads the edited bench, then loads the other',
          len(json.loads(file.read_text(encoding='utf-8'))['board']['components']) == 6 and name.input_value().startswith('RC low-pass'))
    check('a freshly loaded bench is not marked as edited', p.locator('#bench-edited').is_hidden())

    # Opening a file: checked first, and by drop.
    wrong = {'name': 'notes.json', 'mimeType': 'application/json', 'buffer': b'{}'}
    p.locator('#palette [data-kind=resistor] .gv-palette-add').click()
    p.set_input_files('#project-file', wrong)
    p.locator('#status', has_text='Choose a Galvani bench file').wait_for()
    check('a file that is not a bench is refused without asking to replace anything', not box.is_visible() and 'R2' in ids(p))
    transfer = p.evaluate_handle("""text=>{const t=new DataTransfer();t.items.add(new File([text],'bench.galvani.json',{type:'application/json'}));return t}""",
                                 file.read_text(encoding='utf-8'))
    p.dispatch_event('#board', 'dragover', {'dataTransfer': transfer})
    check('a file held over the window shows where it will go', p.evaluate("document.body.classList.contains('file-over')"))
    p.dispatch_event('#board', 'drop', {'dataTransfer': transfer})
    box.get_by_role('button', name='Don’t save').click()
    p.locator('#status', has_text='Opened DC voltage divider').wait_for()
    check('dropping a bench file opens it', len(ids(p)) == 6 and not p.evaluate("document.body.classList.contains('file-over')"))

    # Board commands.
    p.select_option('#exercise-select', 'divider')
    handle('R1').click()
    field = p.locator('#inspector .gp-input').first
    field.fill('4k7')
    field.press('Enter')
    check('values can be typed as on a schematic', field.input_value() == '4700')
    field.fill('5V')
    field.press('Enter')
    check('a value in the wrong unit is refused', field.get_attribute('aria-invalid') == 'true')
    field.press('Escape')
    handle('R1').click()
    p.keyboard.press('Control+d')
    check('Ctrl+D duplicates the module with its settings, focused and unwired',
          'R3' in ids(p) and field.input_value() == '4700' and leads(p) == 6
          and handle('R3').evaluate('e=>e===document.activeElement'))
    handle('R2').click(button='right')
    menu = p.locator('.board-menu')
    check('right-click opens module commands and selects the module',
          menu.is_visible() and p.locator('[data-component-id=R2]').evaluate("e=>e.classList.contains('gb-selected')"))
    if a.proof:
        p.screenshot(path=a.proof / 'module-menu.png')
    command(p, 'disconnect')
    check('Disconnect leads clears only that module', leads(p) == 3 and 'R2' in ids(p) and not menu.count())
    p.keyboard.press('Control+z')
    check('and undoes in one step', leads(p) == 6)
    handle('R3').focus()
    p.keyboard.press('Shift+F10')
    p.keyboard.press('ArrowUp')
    check('the menu works from the keyboard', p.evaluate("document.activeElement.dataset.boardCommand") == 'remove')
    p.keyboard.press('Enter')
    check('and runs the focused command', 'R3' not in ids(p) and not menu.count())
    p.locator('.g24-bay[data-slot=A2]').click(button='right')
    command(p, 'install')
    picker = p.locator('#g24-bay-picker')
    check('an empty bay offers Install module', picker.is_visible())
    check('every module in the picker has a symbol',
          picker.locator('[data-pick-kind]').count() == picker.locator('.g24-pick-icon svg').count() > 10)
    picker.locator('input').fill('ammeter')
    picker.locator('input').press('Enter')
    check('Enter in the picker installs the first match', 'AM1' in ids(p) and not picker.is_visible())

    p.locator('[data-component-id=AM1]').click(position={'x': 40, 'y': 70})
    p.keyboard.press('Delete')
    check('Delete removes the module selected by its face', 'AM1' not in ids(p))
    handle('R1').click()
    p.keyboard.press('Escape')
    check('Escape clears the selection', not p.locator('.gb-selected').count())
    p.keyboard.press('Control+Enter')
    check('Ctrl+Enter turns bench power on', p.locator('#power-toggle').get_attribute('aria-pressed') == 'true')
    zoom = lambda: p.locator('.gb-zoom-label').inner_text()
    p.locator('.gb-scroll').focus()
    start = zoom()
    p.keyboard.press('+')
    bigger = zoom()
    p.keyboard.press('0')
    check('+ and 0 zoom and refit while the board has focus', bigger != start and zoom() == start, (start, bigger, zoom()))
    name.click()
    name.press('End')
    p.keyboard.type('+0r')
    check('the same keys only type text in a field', name.input_value().endswith('+0r') and zoom() == start)
    p.keyboard.press('Tab')
    p.select_option('#g24-layout', 'free')
    handle('R1').click()
    p.keyboard.press('r')
    check('R rotates on the free bench', '90deg' in p.locator('[data-component-id=R1]').get_attribute('style'))

    # One window frame.
    frames = {}
    for menu_name, item in [('file', 'schematic'), ('file', 'print'), ('instruments', 'step'), ('instruments', 'scope'),
                            ('instruments', 'spectrum'), ('instruments', 'synchroscope'), ('instruments', 'relay'), ('instruments', 'motor'),
                            ('tools', 'parameter-sweep'), ('tools', 'table'), ('tools', 'inspect'), ('help', 'guide')]:
        p.click('#m24-' + menu_name)
        p.click(f'[data-command="{item}"]')
        frames[item] = p.locator('dialog[open]').evaluate("""d=>{const h=d.querySelector('h2'),b=[...d.querySelectorAll('button')].find(b=>b.textContent.trim()==='Close'),
          s=getComputedStyle(h),c=getComputedStyle(b);return [s.fontSize,s.fontWeight,s.color,c.color,c.backgroundColor,c.borderColor,c.height,getComputedStyle(d,'::backdrop').backgroundColor].join('|')}""")
        p.mouse.click(4, 896)
        if p.locator('dialog[open]').count():
            check(f'{item} closes from its backdrop', False)
            p.keyboard.press('Escape')
    check('all twelve tool windows share one title bar, Close button and backdrop', len(set(frames.values())) == 1, frames)
    groups = p.locator('#exercise-select optgroup').evaluate_all('xs=>xs.map(x=>[x.label,x.children.length])')
    check('examples are grouped and none is lost', sum(n for _, n in groups) == 17 and all(n for _, n in groups), groups)

    for width in (320, 390, 768, 1024):
        q = bench(viewport={'width': width, 'height': 800}, has_touch=width < 800)
        q.locator('#palette [data-kind=resistor] .gv-palette-add').first.evaluate('e=>e.click()')
        q.locator('#new-project').click()
        ok = q.evaluate("document.documentElement.scrollWidth<=innerWidth && document.querySelector('#ask-dialog').getBoundingClientRect().right<=innerWidth")
        check(f'{width}px: the question and status bar fit', ok)
        q.close()
    check('no native confirm boxes and no page errors', 'confirm' not in native and not errors, (native, errors))
    b.close()
print(f'{len(failed)} failed' if failed else 'All workbench checks passed.')
raise SystemExit(bool(failed))
