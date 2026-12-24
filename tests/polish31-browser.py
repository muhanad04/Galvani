"""Input/render regression checks against the detached offline release."""
import argparse
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

cli=argparse.ArgumentParser(description=__doc__)
cli.add_argument('html',type=Path)
cli.add_argument('--chrome',required=True)
cli.add_argument('--proof',type=Path,required=True)
a=cli.parse_args()
a.proof.mkdir(parents=True,exist_ok=True)
checks=[]
def check(name,ok):
    assert ok,name
    checks.append(name)
    print('PASS',name,flush=True)
def box_point(l):
    b=l.bounding_box()
    return b['x']+b['width']/2,b['y']+b['height']/2
def xy(l):
    return l.evaluate('e=>[parseFloat(e.style.left),parseFloat(e.style.top)]')
def phase(p):
    return p.locator('.gb-paper').evaluate('e=>new DOMMatrix(getComputedStyle(e).transform).a')
def step(p):
    p.evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')

with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=a.chrome,args=['--no-sandbox','--disable-dev-shm-usage'])
    errors=[];network=[]
    def load(width,height):
        p=b.new_page(viewport={'width':width,'height':height},offline=True)
        p.on('pageerror',lambda err:errors.append(str(err)))
        p.on('request',lambda req:network.append(req.url) if req.url.startswith(('http:','https:')) else None)
        p.goto(a.html.resolve().as_uri());p.evaluate('document.fonts.ready')
        expect(p.locator('.gb-module').first).to_be_visible()
        return p
    p=load(1440,950)
    check('Version on bench is 3.3',p.locator('.gs-version').inner_text()=='3.3')
    p.screenshot(path=str(a.proof/'Galvani-3.1-Bench.png'))
    # Rack: rejected bay and escaping do not alter model or lead routes.
    supply=p.locator('.gb-module[data-kind=dc-source]').first
    handle=supply.locator('.gb-handle')
    check('Default bench uses rack',p.locator('.gb-paper').get_attribute('data-layout')=='rack')
    original=supply.get_attribute('data-slot')
    bx,by=box_point(p.locator('.g24-bay[data-slot=B2]'))
    x,y=box_point(handle)
    p.mouse.move(x,y);p.mouse.down();p.mouse.move(bx,by,steps=8)
    expect(p.locator('.g24-bay[data-slot=B2]')).to_have_attribute('data-drop','reject')
    check('Moving module draws over other modules, below leads',
        supply.evaluate('e=>getComputedStyle(e).zIndex')=='1')
    p.screenshot(path=str(a.proof/'Galvani-3.1-Rack-Drag.png'))
    p.keyboard.press('Escape');p.mouse.up()
    check('Escape removes preview and bay highlight without moving module',
        supply.get_attribute('data-slot')==original and
        p.locator('.gb-dragging,[data-drop=reject],[data-drop=ok]').count()==0 and
        supply.evaluate('e=>new DOMMatrix(getComputedStyle(e).transform).e')==0)
    # A quick valid rack drop must use the release bay even before a new paint.
    x,y=box_point(handle)
    dx,dy=box_point(p.locator('.g24-bay[data-slot=A2]'))
    p.mouse.move(x,y);p.mouse.down();p.mouse.move(x+8,y);step(p)
    p.context.new_cdp_session(p).send('Input.dispatchMouseEvent',{'type':'mouseReleased',
        'x':dx,'y':dy,'button':'left','buttons':0,'clickCount':1})
    check('Rack drop uses the bay under the final release',
        supply.get_attribute('data-slot')=='A2' and p.locator('.gb-dragging,[data-drop=ok]').count()==0)
    p.keyboard.press('Control+z')
    check('One Undo restores the original rack position',supply.get_attribute('data-slot')==original)
    # Choosing Free placement uses real menu actions.
    p.locator('#m24-view').click();p.locator('[data-command=free]').click()
    p.get_by_role('button',name='Fit modules in view').click()
    part=p.locator('[data-component-id=R1]');h=part.locator('.gb-handle')
    h.scroll_into_view_if_needed()
    x,y=box_point(h);start=xy(part);scale=phase(p)
    wires=p.locator('.gb-wire-hit');routes=wires.evaluate_all('es=>es.map(e=>e.getAttribute("d"))')
    p.mouse.move(x,y);p.mouse.down();p.mouse.move(x+9,y+9);step(p)
    move_a=part.evaluate('e=>new DOMMatrix(getComputedStyle(e).transform).e')
    p.mouse.move(x+10,y+9);step(p)
    move_b=part.evaluate('e=>new DOMMatrix(getComputedStyle(e).transform).e')
    check('Sub-grid movement follows the pointer instead of stepping',
        abs(move_b-move_a-1/scale)<.01 and xy(part)==start)
    advanced=wires.evaluate_all('es=>es.map(e=>e.getAttribute("d"))')
    check('Attached leads follow the preview, unrelated paths stay put',
        0<sum(x!=y for x,y in zip(routes,advanced))<len(routes))
    # Test W3C capture loss with a previously captured real mouse.
    p.evaluate("""() => {
      const h=document.querySelector('[data-component-id=R1] .gb-handle');
      for(let id=1;id<10;id++)if(h.hasPointerCapture(id))h.releasePointerCapture(id);
    }""")
    p.mouse.move(x+35,y+20);step(p);p.mouse.up()
    check('Unexpected capture loss rolls back the preview and leads',
        xy(part)==start and wires.evaluate_all('es=>es.map(e=>e.getAttribute("d"))')==routes
        and p.locator('.gb-dragging').count()==0)
    # Release coordinates may differ from the most recent painted position.
    p.mouse.move(x,y);p.mouse.down();p.mouse.move(x+8,y);step(p)
    cdp=p.context.new_cdp_session(p)
    cdp.send('Input.dispatchMouseEvent',{'type':'mouseReleased','x':x+39,'y':y+22,'button':'left','buttons':0,'clickCount':1})
    step(p)
    check('Free-bench release uses final event position and existing 20-unit snap',
        xy(part)==[int((start[0]+39/scale+10)//20)*20,int((start[1]+22/scale+10)//20)*20])
    check('The move keeps all patch leads',wires.count()==len(routes))
    p.close()
    p=load(390,260)
    p.locator('#m24-instruments').focus()
    scroll=p.evaluate('scrollY')
    p.keyboard.press('ArrowUp')
    menu=p.locator('#m24-popup')
    expect(menu).to_be_visible()
    def in_menu():
        return menu.evaluate('''e=>{const a=document.activeElement.getBoundingClientRect(), b=e.getBoundingClientRect();return a.top>=b.top && a.bottom<=b.top+e.clientHeight+e.clientTop}''')
    check('Opening a short menu from the keyboard reveals the last row',
         p.locator(':focus').get_attribute('data-command')=='motor' and in_menu())
    check('Revealing the row does not scroll the document',p.evaluate('scrollY')==scroll)
    p.screenshot(path=str(a.proof/'Galvani-3.1-Compact-Menu.png'))
    p.keyboard.press('Home')
    check('Home reveals first row within the menu',in_menu() and p.locator(':focus').get_attribute('data-command')=='metering')
    p.evaluate('window.scrollTo(0,350)')
    expect(menu).not_to_be_visible()
    check('Scrolling the menu button offscreen closes the popup',p.locator('#m24-instruments').get_attribute('aria-expanded')=='false')
    p.close()
    check('Offline with no JavaScript errors',not network and not errors)
    b.close()
print(f'{len(checks)}/{len(checks)} checks')
