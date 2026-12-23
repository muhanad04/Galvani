"""Browser acceptance for Galvani 2.6: local drafts, focus, short feedback.
Run against the shipped standalone: python3 tests/operator26-browser.py HTML [--proof DIR].
"""
from pathlib import Path
import argparse, os, re, shutil, tempfile
from playwright.sync_api import sync_playwright, expect

p = argparse.ArgumentParser(description=__doc__)
p.add_argument('html',type=Path)
p.add_argument('--chrome',default=os.getenv('CHROME_BIN'))
p.add_argument('--proof',type=Path)
opt=p.parse_args()

def verify(label,condition):
    assert condition,label
    print('PASS',label,flush=True)

def open_bench(ctx,path):
    p=ctx.new_page()
    p.set_default_timeout(16000)
    p.goto(path.as_uri(),wait_until='domcontentloaded',timeout=90000)
    p.locator('.gb-jack').first.wait_for()
    return p

def focused(p):
    return p.evaluate("document.activeElement.getAttribute('aria-label')")

def units(p):
    return p.locator('.gb-module').count(),p.locator('.gb-wire').count()

def test_keys_and_short(b,path,proof):
    with b.new_context(offline=True,viewport={'width':1440,'height':900},reduced_motion='reduce') as ctx:
        p=open_bench(ctx,path)
        jack=lambda name: p.get_by_role('button',name=name,exact=True)
        handle=lambda name: p.get_by_role('button',name=re.compile(name))
        intro=units(p)
        verify('stock divider: 5 modules / 6 leads',intro==(5,6))
        handle(r'^DC supply V1, bay').press('Enter')
        for _ in range(5):
            if focused(p)=='R1 A socket':break
            p.keyboard.press('Tab')
        verify('bench can be navigated by Tab to R1.A after selecting supply V1',focused(p)=='R1 A socket')
        p.keyboard.press('Delete')
        p.keyboard.press('Backspace')
        verify('Delete or Backspace on R1.A cannot remove the selected V1',units(p)==intro and focused(p)=='R1 A socket')
        p.locator('.gb-scroll').press('Delete')
        verify('Delete on blank patchboard does not remove the selected V1',units(p)==intro)
        handle(r'^DC supply V1, bay').press('Delete')
        verify('Delete on a module handle removes that module and moves focus to the now empty A1',units(p)==(4,4) and 'Bay A1' in (focused(p) or ''))
        p.keyboard.press('Control+z')
        verify('Undo restores equipment, its two leads, and its handle focus',units(p)==intro and 'DC supply V1' in (focused(p) or ''))
        lead=p.locator('.gb-wire-hit').first
        label=lead.get_attribute('aria-label')
        lead.press('Backspace')
        verify('Backspace on a focused lead removes only that lead and focuses a socket',units(p)==(5,5) and 'socket' in (focused(p) or ''))
        p.keyboard.press('Control+z')
        verify('Undo restores the lead and lands on that lead',units(p)==intro and focused(p)==label)
        handle(r'^Resistor R2, bay').press('Enter')
        edit=p.locator('#inspector input.gp-input').first
        edit.fill('2000')
        edit.press('Home')
        edit.press('Delete')
        verify('Delete in a parameter edits only text',edit.input_value()=='000' and units(p)==intro)
        edit.press('Escape')
        p.locator('#power-toggle').click()
        verify('edited topology undoes to an ordinary 6 V divider',p.locator('#quick-reading').inner_text()=='VM1 6 V')
        jack('V1 + socket').press('Enter')
        jack('V1 − socket').press('Enter')
        status=p.locator('#status')
        result=p.locator('#quick-reading')
        verify('powered short is diagnosed in shelf and live status with an action',
            'V1 is shorted' in result.inner_text() and 'Remove the lead or closed switch' in status.inner_text())
        verify('meter does not show a solved reading during a short','Not solved' in p.locator('#instruments').inner_text())
        if proof:p.screenshot(path=proof/'26-short-diagnosis.png',animations='disabled',timeout=25000)
        p.evaluate("""window.faultEvents=[];new MutationObserver(()=>faultEvents.push(document.querySelector('#status').textContent)).observe(document.querySelector('#status'),{childList:true,subtree:true,characterData:true})""")
        handle(r'^Resistor R2, bay').press('Enter')
        jack('R1 A socket').press('Enter')
        p.keyboard.press('Escape')
        handle(r'^Resistor R2, bay').press('Enter')
        verify('unrelated clicks and cancel do not reannounce the same fault',not any('V1 is shorted' in x for x in p.evaluate('faultEvents')))
        p.locator('.gb-scroll').press('Control+z')
        verify('undo clears the fault once and restores the 6 V reading','Supply short cleared' in status.inner_text() and result.inner_text()=='VM1 6 V')

def test_drafts(b,path,proof):
    with b.new_context(offline=True,accept_downloads=True,viewport={'width':1280,'height':900},reduced_motion='reduce') as ctx:
        p=open_bench(ctx,path)
        dialogs=[];p.on('dialog',lambda d:(dialogs.append(d.type),d.accept()))
        name=p.locator('#project-name')
        note=p.locator('#g26-draft-note')
        draft=p.locator('[data-bench-draft]')
        fresh=lambda: p.evaluate("window.dispatchEvent(new Event('beforeunload',{cancelable:true}))")
        verify('unchanged bench has neither a warning nor draft banner',fresh() and not draft.is_visible())
        name.fill('In-progress lab')
        name.press('Tab')
        p.locator('#palette [data-kind=capacitor] .gv-palette-add').first.click()
        p.get_by_role('button',name='V1 + socket',exact=True).press('Enter')
        p.get_by_role('button',name='C1 A socket',exact=True).press('Enter')
        slot=p.locator('.gb-module[data-component-id=C1]').get_attribute('data-slot')
        p.locator('#power-toggle').click()
        verify('dirty bench warns and shows local draft',not fresh() and 'Draft saved in this browser' in note.inner_text())
        p.reload(wait_until='domcontentloaded',timeout=90000)
        verify('real reload prompted before leaving', 'beforeunload' in dialogs)
        recovered=p.locator('.gb-module[data-component-id=C1]')
        print('recovered:',name.input_value(),'capacitor slot',slot,'→',recovered.get_attribute('data-slot'),'modules and leads',units(p),flush=True)
        verify('draft recovered, name, sixth module, added lead and rack slot intact',name.input_value()=='In-progress lab' and recovered.get_attribute('data-slot')==slot and units(p)==(6,7))
        verify('restored draft is unpowered and visibly recovered',p.locator('#power-toggle').get_attribute('aria-pressed')=='false' and 'Draft restored. Power is off.' in note.inner_text())
        if proof:p.screenshot(path=proof/'26-recovered-draft.png',animations='disabled',timeout=25000)
        draft.get_by_role('button',name='Discard draft').click()
        question=p.locator('#ask-dialog');asked=question.is_visible() and p.locator('#project-name').input_value()=='In-progress lab'
        question.get_by_role('button',name='Discard draft').click()
        verify('explicit confirmed discard returns to last baseline and clears warning', asked and name.input_value()=='DC voltage divider' and units(p)==(5,6) and fresh() and not draft.is_visible())
        name.fill('Saved independently')
        name.press('Tab')
        with p.expect_download(timeout=12000):
            p.get_by_role('button',name='Save bench').click()
        verify('portable bench save clears the dirty draft and unload warning',fresh() and not draft.is_visible())

def test_unavailable(b,path):
    with b.new_context(offline=True) as ctx:
        ctx.add_init_script("Object.defineProperty(window, 'localStorage', {get(){throw new DOMException('Denied','SecurityError')}})")
        p=open_bench(ctx,path)
        note=p.locator('#g26-draft-note')
        verify('storage denied: rack still initializes and banner says Save',units(p)==(5,6) and 'Save the bench before leaving.' in note.inner_text())
        p.locator('#palette [data-kind=capacitor] .gv-palette-add').first.click()
        verify('storage denied: bench editable, warning still active and no false persisted claim',
               units(p)==(6,6) and not p.evaluate("window.dispatchEvent(new Event('beforeunload',{cancelable:true}))") and 'draft saved' not in note.inner_text())

with tempfile.TemporaryDirectory() as d:
    html=Path(d)/'Galvani-operator.html'
    shutil.copy2(opt.html.resolve(),html)
    if opt.proof:opt.proof.mkdir(parents=True,exist_ok=True)
    with sync_playwright() as pw:
        b=pw.chromium.launch(executable_path=opt.chrome,args=['--no-sandbox','--disable-dev-shm-usage'])
        test_keys_and_short(b,html,opt.proof)
        test_drafts(b,html,opt.proof)
        test_unavailable(b,html)
