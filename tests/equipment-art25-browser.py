"""Inspect four original photo plates through Galvani's actual offline user interface.
python tests/equipment-art25-browser.py Open_Galvani.html --chrome /path/to/chromium --proof /tmp/proof
"""
from pathlib import Path
import argparse, base64, hashlib, tempfile
from playwright.sync_api import sync_playwright
from support import accept_dialogs
p=argparse.ArgumentParser();p.add_argument("file",type=Path);p.add_argument('--chrome');p.add_argument('--proof',type=Path);p.add_argument('--allow-fallback',action='store_true',help='For a pre-art layout smoke pass only')
a=p.parse_args()
if a.proof:a.proof.mkdir(parents=True,exist_ok=True)
faults=[]; n=0
def check(x,msg):
    global n
    if not x:raise AssertionError(msg)
    n+=1;print('PASS',msg,flush=True)
def start(c,w,h):
    ctx=c.new_context(offline=True,viewport={'width':w,'height':h},device_scale_factor=1,reduced_motion='reduce')
    t=ctx.new_page();t.set_default_timeout(30000);t.set_default_navigation_timeout(90000)
    t.on('request',lambda q:faults.append(q.url) if q.url.startswith(('http:','https:')) else None)
    t.on('pageerror',lambda e:faults.append(str(e)))
    t.goto(url,wait_until='domcontentloaded');t.locator('.gb-module').first.wait_for();t.evaluate('document.fonts.ready');return t
def imageinfo(loc):
    return loc.evaluate("""async e=>{let s=getComputedStyle(e).backgroundImage;let u=s.slice(4,-1).replace(/^["']|["']$/g,'');let im=new Image();im.src=u;await im.decode();return [u,im.naturalWidth,im.naturalHeight]}""")
def proof(t,name):
    if a.proof:t.screenshot(path=str(a.proof/name),animations='disabled')
with tempfile.TemporaryDirectory() as temp, sync_playwright() as pw:
    fp=Path(temp)/'Galvani.html';raw=a.file.read_bytes();fp.write_bytes(raw);url=fp.as_uri();print("SHA256",hashlib.sha256(raw).hexdigest(),flush=True)
    browser=pw.chromium.launch(executable_path=a.chrome,headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
    t=start(browser,1440,900)
    accept_dialogs(t)
    t.locator('#new-project').click()
    for label in ['DC supply','Induction motor','Switched resistive load','Relay coil']:
        t.get_by_role('button',name='Add '+label+' to board',exact=True).click()
    shell=t.locator('.gb-module')
    checks=shell.evaluate_all("""ms=>ms.map(m=>{const f=m.querySelector('.gb-face'),s=getComputedStyle(f,'::before'),r=f.getBoundingClientRect(),v=f.lastElementChild.getBoundingClientRect();return [m.dataset.kind,s.backgroundImage.includes('data:image/webp;base64,'),v.right<=r.right+2&&v.left>=r.left-2]})""")
    check(len(checks)==4 and all(row[1] and row[2] for row in checks),'four improved mounted images coexist with working face controls')
    b=t.locator('.gb-module[data-kind=load-bank] [data-field=s1]');before=b.get_attribute('aria-pressed');b.click()
    check(t.locator('.gb-module[data-kind=load-bank] [data-field=s1]').get_attribute('aria-pressed')!=before,'mounted load-bank physical switch remains clickable')
    t.locator('#project-name').fill('Equipment cabinet');t.locator('#project-name').press('Enter')
    t.locator('.gb-module[data-kind="induction-motor"] .gb-handle').click();t.locator('.g24-cutaway summary').click()
    for loc in ('.gs-library','.gv-palette-scroll'):t.locator(loc).evaluate('e=>e.scrollTo(0,0)')
    proof(t,'Galvani-2.5-Equipment-rack.png')
    t.context.close()
    t=start(browser,1300,900)
    for key,kind,pins in [('motor22','induction-motor',['A','B','C']),('relay22','relay-coil',['+','−']),('divider','dc-source',['+','−']),('commission','load-bank',['A','B'])]:
        t.locator('#exercise-select').select_option(key)
        t.locator(f'.gb-module[data-kind="{kind}"] .gb-handle').first.click()
        ctl=t.locator(f'.g24-cutaway[data-kind="{kind}"]')
        if not ctl.evaluate('e=>e.open'):ctl.locator('summary').click()
        trigger=ctl.get_by_role('button',name='Open equipment plate');trigger.focus();trigger.press('Enter')
        d=t.locator('#g25-equipment-plate')
        check(d.is_visible() and d.locator('.ge25-close').evaluate('e=>e===document.activeElement'),kind+' opens accessibly')
        u,w,h=imageinfo(d.locator('.ge25-plate-art'));check(u.startswith('data:image/webp;base64,') and w>=384 and h>=384,kind+' study pixels embedded and decoded')
        check(d.locator('.ge25-pins li').all_inner_texts()==pins,kind+' real catalog terminals')
        check(d.get_by_role('heading', name='Model', exact=True).count()==1,kind+' model boundary present')
        mb=d.locator('.ge25-marker');check(mb.count()==3 and mb.nth(0).get_attribute('aria-pressed')=='true',kind+' exposes three physical part markers')
        mb.nth(1).focus();mb.nth(1).press('Enter');check(mb.nth(1).get_attribute('aria-pressed')=='true' and d.locator('.ge25-cap').inner_text().startswith('2.'),kind+' marker updates the caption using keyboard')
        if kind=='induction-motor':
            check('Rotor' in d.locator('.ge25-cap').inner_text(),'motor points to the rotor in the actual cutaway')
            proof(t,'Galvani-2.5-Equipment-plate.png')
        d.get_by_role('button',name='Overview',exact=True).click()
        check(d.locator('.ge25-marker:visible').count()==0,kind+' overview has no mislocated pins')
        old,_,_=imageinfo(d.locator('.ge25-plate-art'))
        check((old!=u or a.allow_fallback) and old.startswith('data:image/webp;base64,'),kind+' can compare independent overview and construction')
        t.keyboard.press('Escape');d.wait_for(state='detached');check(not d.count() and trigger.evaluate('e=>e===document.activeElement'),kind+' closes and returns keyboard focus')
    t.context.close()
    t=start(browser,390,844);t.locator('#exercise-select').select_option('commission')
    t.locator('.gb-module[data-kind=load-bank] .gb-handle').click();panel=t.locator('.g24-cutaway[data-kind=load-bank]');panel.locator('summary').click();panel.get_by_role('button',name='Open equipment plate').click()
    d=t.locator('#g25-equipment-plate');check(d.evaluate('e=>{let r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1&&r.top>=0&&r.bottom<=innerHeight+1}'),'390px modal fits phone')
    check(d.evaluate('e=>e.scrollWidth<=e.clientWidth+1'),'no sideways dialog scrolling')
    proof(t,'Galvani-2.5-Equipment-plate-phone.png')
    d.get_by_role('button',name='Close',exact=True).click();d.wait_for(state='detached');check(not d.count(),'phone closes with visible button')
    t.context.close();browser.close();check(not faults,'no network requests or uncaught errors')
    print(f'{n} browser checks passed')
