"""Chromium board gesture gate: python tests/gestures21.py Open_Galvani.html."""
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from functools import partial
from threading import Thread
from pathlib import Path
from playwright.sync_api import sync_playwright
import sys,math,os
from support import accept_dialogs
class Quiet(SimpleHTTPRequestHandler):
 def log_message(self,*_):pass
server=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=str((Path(__file__).resolve().parents[1]/'app'))));Thread(target=server.serve_forever,daemon=True).start()
url=(Path(sys.argv[1]).resolve().as_uri() if '://' not in sys.argv[1] else sys.argv[1]) if len(sys.argv)>1 else f'http://127.0.0.1:{server.server_port}/index.html'
def local(p):return p.locator('.gb-scroll')
def scale(p):return p.locator('.gb-paper').evaluate('e=>new DOMMatrix(getComputedStyle(e).transform).a')
def pos(p):return local(p).evaluate('e=>[e.scrollLeft,e.scrollTop]')
def world(p,x,y):
 r=p.locator('.gb-paper').bounding_box();level=scale(p)
 return [(x-r['x'])/level,(y-r['y'])/level]
def blank(p):
 r=local(p).bounding_box()
 for ry in (.82,.18,.75,.12,.61):
  for rx in (.32,.49,.67,.23,.78):
   x,y=[r[d]+r[dim]*s for d,dim,s in zip(('x','y'),('width','height'),(rx,ry))]
   if p.evaluate('([x,y])=>document.elementFromPoint(x,y)?.classList.contains("gb-paper")',[x,y]):return x,y
 raise AssertionError('No empty board point found')
def pan(p,dx=-73,dy=-38):
 x,y=blank(p);p.mouse.move(x,y);p.mouse.down();p.mouse.move(x+dx,y+dy,steps=7)
 assert local(p).evaluate('e=>e.classList.contains("gb-panning")')
 p.mouse.up();assert not local(p).evaluate('e=>e.classList.contains("gb-panning")')
def fixture(pg,key):
 pg.locator('#exercise-select').select_option(key);pg.locator('.gb-jack').first.wait_for()
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get('CHROME_BIN'),args=['--no-sandbox','--disable-dev-shm-usage'])
 p=b.new_page(viewport={'width':1500,'height':950},offline=url.startswith('file:'));errs=[];p.on('pageerror',lambda err:errs.append(str(err)));accept_dialogs(p)
 p.goto(url);p.locator('.gb-module').first.wait_for();p.evaluate('document.fonts.ready')
 p.locator('#g24-layout').select_option('free')
 # No view scaling or preventDefault where the wheel is off-canvas.
 p.evaluate("window.wheelSeen=[];window.addEventListener('wheel',e=>wheelSeen.push([e.ctrlKey,e.defaultPrevented]),{passive:true})")
 r=local(p).bounding_box();x,y=float(r['x']+r['width']*.57),float(r['y']+r['height']*.59)
 level0=scale(p);before=world(p,x,y);p.mouse.move(x,y);p.keyboard.down('Control');p.mouse.wheel(0,-125);p.keyboard.up('Control');p.wait_for_timeout(150)
 after=world(p,x,y);dz=max(abs(a-b) for a,b in zip(before,after));assert scale(p)>level0 and dz*scale(p)<1.05,(before,after,dz)
 assert p.evaluate('wheelSeen').pop()==[True,True]
 assert p.locator('.gb-zoom-label').inner_text()==f'{round(scale(p)*100)}%'
 p.mouse.move(1284,130);p.keyboard.down('Control');p.mouse.wheel(0,-50);p.keyboard.up('Control');p.wait_for_timeout(150);assert p.evaluate('wheelSeen').pop()==[True,False]
 p.mouse.move(x,y);lvl=scale(p);st=pos(p)[1];p.mouse.wheel(0,47);p.wait_for_timeout(140)
 assert pos(p)[1]>st and scale(p)==lvl
 assert p.evaluate('wheelSeen').pop()==[False,False]
 # Pan by same displacement as pointer and keep the selected/armed state.
 h=p.locator('[data-component-id="R1"] .gb-handle');h.click();assert p.locator('.gb-selected').count()==1
 before=pos(p);pan(p);after=pos(p)
 assert [after[0]-before[0],after[1]-before[1]]==[73,38],(before,after)
 assert p.locator('.gb-selected').get_attribute('data-component-id')=='R1'
 if os.environ.get('GALVANI_GESTURE_PROOF'):p.screenshot(path=os.environ['GALVANI_GESTURE_PROOF'])
 j=p.locator('[data-component-id="R1"] [data-pin="a"]');j.click();assert j.get_attribute('aria-pressed')=='true'
 pan(p,-44,-21);assert j.get_attribute('aria-pressed')=='true' and p.locator('.gb-wire').count()==6
 p.keyboard.press('Escape');assert j.get_attribute('aria-pressed')=='false'
 # Placement: dragging over open grid does not place; a subsequent click does.
 p.locator('[data-kind="capacitor"] button').first.click()
 n=p.locator('.gb-module').count();pan(p,55,25)
 assert p.locator('.gb-module').count()==n and p.locator('.gb-placing').count()==1
 xy=blank(p);p.mouse.click(*xy);assert p.locator('.gb-module').count()==n+1
 # Ordinary empty-space click still clears selection; equipment dragging moves the part, not the viewport.
 p.mouse.click(*blank(p));assert p.locator('.gb-selected').count()==0
 p.get_by_role('button',name='Fit modules in view').click()
 part=p.locator('[data-component-id="R1"]');h=part.locator('.gb-handle');h.scroll_into_view_if_needed()
 xy=h.bounding_box();px,py=xy['x']+xy['width']/2,xy['y']+xy['height']/2
 old=part.evaluate('e=>[e.style.left,e.style.top]');oldpos=pos(p)
 p.mouse.move(px,py);p.mouse.down();p.mouse.move(px+44,py+39,steps=7);p.mouse.up()
 assert part.evaluate('e=>[e.style.left,e.style.top]')!=old and pos(p)==oldpos and p.locator('.gb-wire').count()==6
 p.keyboard.press('Escape');p.get_by_role('button',name='Fit modules in view').click()
 z=scale(p);p.get_by_role('button',name='Zoom in',exact=True).click();assert scale(p)>z
 p.get_by_role('button',name='Zoom out',exact=True).focus();p.keyboard.press('Space');assert abs(scale(p)-z)<1e-4
 assert not errs,errs
 print(f'PASS anchored Ctrl+wheel zoom error {dz*scale(p):.3f} px before any edge clamp, normal scrolling, off-canvas Ctrl+wheel not canceled; exact 73×38px mouse pan, no lost selection or pending pin, no unintended placement; equipment drag, Fit and keyboard +/- independent')
 # Real mobile input dispatch, not synthetic scrolling: touch remains native.
 q=b.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,offline=url.startswith('file:'));q.goto(url);q.locator('.gb-module').first.wait_for()
 r=local(q).bounding_box();x,y=(r['x']+12,r['y']+r['height']*.68);z=scale(q);before=pos(q)
 assert q.evaluate('([x,y])=>document.elementFromPoint(x,y)?.classList.contains("gb-paper")',[x,y])
 c=q.context.new_cdp_session(q)
 c.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':x,'y':y}]})
 for i in range(1,12):
  c.send('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':[{'x':x,'y':y-i*8}]})
 c.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]});q.wait_for_timeout(350)
 assert pos(q)[1]>before[1] and scale(q)==z and q.locator('.gb-panning').count()==0,(before,pos(q))
 assert q.locator('.gb-wire').count()==6
 print('PASS browser-native touch drag scrolls vertically without zoom, mouse panning artifacts or patch changes')
 b.close()
server.shutdown()
