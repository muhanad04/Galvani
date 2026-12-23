"""Audit rendered dropdowns and disclosures in the portable, offline HTML.
Example: CHROME_BIN=/tmp/chromium python3 tests/controls27-browser.py Open_Galvani.html
"""
import argparse, os, tempfile, shutil
from pathlib import Path
from playwright.sync_api import expect, sync_playwright

parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument("html", type=Path)
parser.add_argument("--chrome", default=os.environ.get("CHROME_BIN"))
args=parser.parse_args()
count=0

def check(brief, condition):
    global count
    assert condition, brief
    count+=1
    print("PASS",brief,flush=True)

def visit(c, uri):
    page=c.new_page()
    page.set_default_timeout(15000)
    page.set_default_navigation_timeout(45000)
    page.goto(uri,wait_until="domcontentloaded")
    page.locator(".gb-jack").first.wait_for()
    return page

def choices(page):
    return page.locator("select:visible").evaluate_all("""es=>es.map(e=>{
      const g=getComputedStyle(e);
      return [e.id||e.name||e.dataset.r||e.outerHTML.slice(0,60),g.appearance,g.backgroundImage,g.paddingInlineEnd];
    })""")

def station(page, menu, command):
    page.get_by_role("menubar").get_by_role("menuitem",name=menu,exact=True).click()
    page.get_by_role("menu").get_by_role("menuitem",name=command,exact=True).click()
    modal=page.locator("dialog[open]")
    expect(modal).to_be_visible()

def audit_modal_selects(page, menu, command, expected_min, prep=None):
    station(page, menu, command)
    dlg=page.locator("dialog[open]")
    if prep:prep(dlg)
    inputs=dlg.locator("select:visible")
    inputs.first.wait_for()
    data=inputs.evaluate_all("""es=>es.map(e=>[getComputedStyle(e).appearance,getComputedStyle(e).backgroundImage])""")
    check(command+" keeps "+str(len(data))+" native selects with a single SVG icon",
          len(data)>=expected_min and all(a=="none" and "data:image/svg+xml" in bg for a,bg in data))
    page.keyboard.press("Escape")
    expect(dlg).to_have_count(0)
    check(command+" restores focus to the menu",page.evaluate("document.activeElement.textContent.trim()")==menu)

def audit_disclosure(page, selector):
    s=page.locator(selector)
    base=s.evaluate("e=>getComputedStyle(e,'::after').backgroundImage")
    check(selector+" paints the shared vector without text glyphs","data:image/svg+xml" in base)
    if not s.evaluate("e=>e.parentElement.open"):
        s.press("Enter")
    check(selector+" opens with a keyboard and rotates the indicator",s.evaluate("""e=> e.parentElement.open &&
      getComputedStyle(e,'::after').transform !== 'none'"""))
    s.press("Space")
    check(selector+" keyboard toggles closed", not s.evaluate("e=>e.parentElement.open"))

with tempfile.TemporaryDirectory() as temp, sync_playwright() as playwright:
    dest=Path(temp)/"Galvani controls.html"
    shutil.copyfile(args.html.resolve(), dest)
    uri=dest.as_uri()
    browser=playwright.chromium.launch(executable_path=args.chrome,args=["--no-sandbox","--disable-dev-shm-usage"])
    with browser.new_context(offline=True, viewport={"width":1440,"height":900}, reduced_motion="reduce") as c:
        page=visit(c,uri)
        check("bench pickers all use SVG decorations",
          len(choices(page))>=3 and all(a=="none" and "data:image/svg+xml" in bg and float(p[:-2])>=20 for _,a,bg,p in choices(page)))
        check("legacy wrapper chevrons cannot duplicate the icon",page.evaluate("""[...document.querySelectorAll('.gs-select-wrap')]
           .every(e=>getComputedStyle(e,'::after').content==='none')"""))
        mode=page.get_by_role("combobox", name="Analysis mode")
        mode.press("ArrowDown")
        expect(mode).to_have_value("ac")
        check("native mode select responds to ArrowDown and retains keyboard focus",
              mode.evaluate("e=>document.activeElement===e && e.matches(':focus-visible')"))
        mode.press("Home")
        expect(mode).to_have_value("dc")
        audit_disclosure(page, "#troubleshooting summary.gt-heading")
        page.locator("[data-component-id=R1] .gb-handle").press("Enter")
        check("generated inspector uses the same icon", "data:image/svg+xml" in page.locator(".g24-move-label select").evaluate("e=>getComputedStyle(e).backgroundImage"))
        page.locator("[data-component-id=V1] .gb-handle").press("Enter")
        audit_disclosure(page, "#inspector .ge25-preview summary")
        audit_modal_selects(page,"File","Export circuit drawing…",1)
        audit_modal_selects(page,"Instruments","Oscilloscope…",1)
        audit_modal_selects(page,"Instruments","Phasor analyzer…",1)
        audit_modal_selects(page,"Instruments","Spectrum analyzer…",1)
        audit_modal_selects(page,"Instruments","Synchroscope…",2)
        page.locator("#power-toggle").click()
        audit_modal_selects(page,"Tools","Data table…",2,lambda dlg:dlg.get_by_role("button",name="Record readings").click())
        load=page.locator("#exercise-select")
        load.select_option("relay22")
        page.locator("#power-toggle").click()
        audit_modal_selects(page,"Instruments","Relay capture…",3)
        load.select_option("motor22")
        page.locator("#power-toggle").click()
        audit_modal_selects(page,"Instruments","Motor and dynamometer…",3)
    with browser.new_context(offline=True,viewport={"width":390,"height":844},has_touch=True,is_mobile=True,reduced_motion="reduce") as c:
        page=visit(c,uri)
        select=page.get_by_role("combobox",name="Analysis mode")
        check("touch controls remain real hit targets",select.evaluate("""e=>{
          const box=e.getBoundingClientRect(); return document.elementFromPoint(box.x+box.width/2,box.y+box.height/2)===e
          && box.right<=innerWidth+1 && getComputedStyle(e).backgroundImage.includes('image/svg+xml');
        }"""))
        check("touch styling does not introduce document overflow",page.evaluate("document.documentElement.scrollWidth<=innerWidth+1"))
        select.tap()
    with browser.new_context(offline=True,forced_colors="active") as c:
        page=visit(c,uri)
        check("forced colors restores the platform icon instead of duplicating it",
              all(a=="auto" and bg=="none" for _,a,bg,p in choices(page)))
        s=page.locator("#troubleshooting summary.gt-heading")
        s.press("Enter")
        check("forced-colors disclosure has a visible high-contrast non-glyph icon",
          s.evaluate("""e=>{const c=getComputedStyle(e,'::after');return e.parentElement.open &&
              c.borderRightStyle==='solid' && c.borderRightWidth==='2px' && c.backgroundImage==='none';}"""))
        check("forced-colors keyboard focus is drawn",s.evaluate("e=>e.matches(':focus-visible') && getComputedStyle(e).outlineStyle==='solid'"))
    browser.close()
    print(count,"checks passed.",flush=True)
