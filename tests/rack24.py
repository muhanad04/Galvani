"""Independent acceptance of a detached Galvani 2.4 file with networking disabled.
Requires playwright Python and Chromium; use CHROME_BIN for a local executable.
Usage: python tests/rack24.py /path/to/Open_Galvani_2.4.html --proof /tmp/proof
"""
import argparse, hashlib, json, math, os, shutil, sys, tempfile, traceback
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from support import accept_dialogs
pa=argparse.ArgumentParser(description=__doc__)
pa.add_argument('html',type=Path);pa.add_argument('--proof',type=Path);pa.add_argument('--chrome',default=os.getenv('CHROME_BIN')); pa.add_argument('--only',default='',help='Comma-separated test groups'); opt=pa.parse_args()
report=[]; errors=[]; network=[]
def chk(label,condition,detail=''):
    report.append(dict(label=label,passed=bool(condition),detail=str(detail)))
    print(('PASS' if condition else 'FAIL'),label,detail,flush=True)
def ss(p,slug):
    if opt.proof:
        opt.proof.mkdir(parents=True,exist_ok=True);p.screenshot(path=str(opt.proof/f'Galvani-2.4-{slug}.png'),animations='disabled')
def create(b,url,w=1440,h=1000,touch=False):
    ctx=b.new_context(viewport=dict(width=w,height=h),device_scale_factor=1,has_touch=touch,is_mobile=touch,
                      offline=True,reduced_motion='reduce',accept_downloads=True)
    p=ctx.new_page();p.set_default_timeout(int(os.getenv("GALVANI_TEST_TIMEOUT_MS","25000")));p.set_default_navigation_timeout(90000)
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.on('console',lambda e:errors.append(e.text) if e.type=='error' else None)
    p.on('request',lambda req:network.append(req.url) if req.url.startswith(('http://','https://')) else None)
    accept_dialogs(p)
    p.goto(url,wait_until='domcontentloaded');p.locator('.gb-jack').first.wait_for();p.evaluate('document.fonts.ready')
    return p
def top(p,s):return p.get_by_role('menubar').get_by_role('menuitem',name=s,exact=True)
def entry(p,menu,pattern):
    import re
    top(p,menu).click()
    return p.get_by_role('menu',exact=False).get_by_role('menuitem',name=re.compile(pattern,re.I)).first
def slots(p):return p.locator('.gb-module').evaluate_all('xs=>Object.fromEntries(xs.map(e=>[e.dataset.componentId,e.dataset.slot]))')
def shaft(p):return p.locator('.gb-wire').evaluate_all('xs=>xs.map(x=>x.getAttribute("d"))')
def val(p):return p.locator('[data-component-id="VM1"] .gb-digits').inner_text().strip()
def board(p):return p.locator('.gb-scroll')
def select(p,s):p.locator('#exercise-select').select_option(s)
def install_from_palette(p,kind,target):
    p.locator(f'#palette [data-kind="{kind}"] .gv-palette-arm').first.click()
    p.locator(f'.g24-bay[data-slot="{target}"]').click()
def fit(p):p.get_by_role('button',name='Fit modules in view',exact=True).click()
def geo(p):
    S=p.locator('.g24-bay').evaluate_all('es=>es.map(e=>{let r=e.getBoundingClientRect();return [e.dataset.slot,r.x,r.y,r.width,r.height]})')
    chk('Nine labelled bays A1 to C3',len(S)==9 and sorted(s[0] for s in S)==sorted(a+str(n) for a in 'ABC' for n in range(1,4)),S)
    xs=sorted(set(round(s[1]) for s in S));ys=sorted(set(round(s[2]) for s in S))
    chk('Genuine 3 × 3 geometry, not a list',len(xs)==len(ys)==3,(xs,ys))
    heights=[max(s[4] for s in S if abs(s[2]-y)<1) for y in ys]
    chk('Full / half-height / full rows in rendered geometry',len(heights)==3 and heights[1]<min(heights[0],heights[2])*.82 and abs(heights[0]-heights[2])<2,heights)
    chk('Five occupied slots / six actual leads',len(slots(p))==5 and len(set(slots(p).values()))==5 and len(shaft(p))==6,slots(p))
    p.locator('#power-toggle').click();chk('Physical divider meter reads 6 V',float(val(p))==6,val(p))
    ss(p,'01-Workbench')
def menus(p):
    bar=p.get_by_role('menubar'); names=bar.locator('[aria-haspopup="menu"]').all_inner_texts()
    chk('Festo main menu order', [t.strip() for t in names]==['File','Edit','View','Instruments','Tools','Help'], names)
    f=top(p,'File');f.focus();p.keyboard.press('ArrowDown')
    m=p.get_by_role('menu');chk('Down arrow opens File and focuses a command',m.is_visible() and p.evaluate('!!document.activeElement.closest("[role=menu]")'))
    p.keyboard.press('Escape');chk('Escape restores File menubar focus',not m.is_visible() and f.evaluate('e=>e===document.activeElement'))
    f.press('ArrowRight');chk('Right arrow moves to Edit',top(p,'Edit').evaluate('e=>e===document.activeElement'))
    top(p,'Instruments').click();ss(p,'02-Instruments');p.keyboard.press('Escape')
def edits(p,tmp):
    p.locator('#power-toggle').click();old=slots(p);ds=shaft(p); h=p.locator('[data-component-id=R1] .gb-handle');h.focus()
    # Move to an adjacent bay from a keyboard handle; source circuitry must not change.
    for key in ('ArrowRight','ArrowLeft','ArrowDown','ArrowUp'):
        prev=slots(p);h.press(key)
        if slots(p)!=prev:break
    after=slots(p)
    chk('Move a connected module to a different bay with arrows',after.get('R1')!=old.get('R1'),(old,after))
    chk('Moving reanchors leads but preserves 6 V',ds!=shaft(p) and len(shaft(p))==6 and float(val(p))==6)
    entry(p,'Edit',r'^Undo$').click();chk('Undo restores exact rack map',slots(p)==old)
    entry(p,'Edit',r'^Redo$').click();chk('Redo reapplies map',slots(p)==after)
    # Public bench-file round trip, using actual download and chooser.
    with p.expect_download() as d:entry(p,'File',r'^Save bench').click()
    fn=tmp/'bench.json';d.value.save_as(fn);payload=json.loads(fn.read_text())
    chk('Saved file has equipment, wires and no opaque blob',len(payload['board']['components'])==5 and len(payload['board']['wires'])==6)
    entry(p,'Edit',r'^Remove all (test |patch )?leads').click()
    wait_confirm(p)
    chk('Remove all leads leaves modules in their slots',len(shaft(p))==0 and slots(p)==after)
    entry(p,'Edit',r'^Undo$').click();chk('Clear leads is one undo step',len(shaft(p))==6 and float(val(p))==6)
    entry(p,'File',r'^New bench').click();wait_confirm(p)
    chk('New bench is a nine-bay empty rack',p.locator('.g24-bay').count()==9 and not slots(p))
    with p.expect_file_chooser() as c:entry(p,'File',r'^Open bench').click()
    c.value.set_files(str(fn));p.locator('.gb-module').first.wait_for()
    chk('Open restores identical physical positions/wires, power off',slots(p)==after and len(shaft(p))==6 and p.locator('#power-toggle').get_attribute('aria-pressed')=='false',(slots(p),after))
    p.locator('#power-toggle').click();chk('Reopened rack calculates the same divider',float(val(p))==6)
    h=p.locator('[data-component-id=R1] .gb-handle');h.focus();h.press('Delete')
    chk('Removing R1 removes only its connected leads',len(slots(p))==4 and 0<len(shaft(p))<6)
    entry(p,'Edit',r'^Undo$').click();chk('Undo restores removed part, position and leads',slots(p)==after and len(shaft(p))==6)
def wait_confirm(p):
    from re import compile,I
    if p.locator('dialog[open]').count(): 
      d=p.locator('dialog[open]').last
      for regex in (r'^(Remove|Clear|Discard|New|Continue|Confirm|Start|Reset|Replace|Yes)',):
        b=d.get_by_role('button',name=compile(regex,I))
        if b.count():b.last.click()
def layouts(p):
    l=p.locator('#g24-layout')
    chk('Opens on rack by default',l.input_value()=='rack')
    l.select_option('free');chk('Free-layout alternative retains previous connectivity',p.locator('.g24-bay:visible').count()==0 and len(shaft(p))==6)
    l.select_option('rack');chk('Return to rack without losing modules/leads',len(slots(p))==5 and len(shaft(p))==6)
    select(p,'empty');target='A1'
    install_from_palette(p,'resistor',target)
    chk('Manual seat placement installs R1 in the chosen slot',slots(p).get('R1')==target,slots(p))
    for target in [a+str(i) for a in ('A','B','C') for i in range(1,4) if a+str(i)!='A1']:
       install_from_palette(p,'resistor',target)
    chk('Populate all nine physical bays',len(slots(p))==9 and len(set(slots(p).values()))==9,slots(p))
    add=p.locator('#palette [data-kind=resistor] .gv-palette-add').last
    if add.is_enabled():add.click()
    chk('Tenth device cannot silently overwrite or overlap',len(slots(p))==9 and len(set(slots(p).values()))==9)
def measure(p):
    select(p,'rc');p.locator('#power-toggle').click()
    ch=p.locator('.gp-channel-val').all_inner_texts()
    chk('AC trainer: 5 V input and 3.536 V at cutoff',len(ch)==2 and abs(float(ch[0].split()[0])-5)<.01 and abs(float(ch[1].split()[0])-3.5355)<.01,ch)
    select(p,'step23-rc');p.locator('#power-toggle').click();p.locator('#g23-board-step').click()
    dlg=p.locator('#g23-step-dialog');dlg.locator('[data-step=run]').click()
    chk('Step scope has two genuine traces and live CSV export',dlg.locator('.gt23-trace').count()==2 and dlg.locator('[data-step=csv]').is_enabled());ss(p,'03-Scope');p.keyboard.press('Escape')
def mobile(p,w):
    chk(f'{w}px document has no horizontal overflow',p.evaluate('document.documentElement.scrollWidth<=innerWidth+1'))
    bar=p.get_by_role('menubar');top(p,'Help').click();m=p.get_by_role('menu')
    chk(f'{w}px open menu fits viewport',m.evaluate('e=>{let r=e.getBoundingClientRect();return r.left>=-1 && r.right<=innerWidth+1 && r.top>=0 && r.bottom<=innerHeight+1}'));p.keyboard.press('Escape')
    if w==390:ss(p,'04-Phone')
def run(b,fn,tmp,*args,w=1440,h=1000,touch=False):
    p=None
    try:
        p=create(b,(tmp/'Bench.html').as_uri(),w,h,touch);fn(p,*args)
    except Exception as e:
        traceback.print_exc(limit=2);chk(fn.__name__,False,repr(e));print("DEBUG",str(errors[-3:]),p.url if p else "No page",flush=True)
    finally:
        if p:p.context.close()
def picker(p):
    select(p,'empty')
    b=p.locator('.g24-bay[data-slot=B2]');b.focus();b.press('Enter')
    d=p.locator('#g24-bay-picker');expect(d).to_be_visible()
    chk('Half-height cabinet filters incompatible source and scope',d.locator('[data-pick-kind=dc-source]').count()==0 and d.locator('[data-pick-kind=scope]').count()==0 and d.locator('[data-pick-kind=resistor]').is_visible())
    d.locator('input[type=search]').fill('induct')
    chk('Bay cabinet search filters named equipment',d.locator('[data-pick-kind]').count()==1 and d.locator('[data-pick-kind=inductor]').is_visible())
    d.locator('[data-pick-kind=inductor]').click();expect(d).not_to_be_visible()
    chk('Installed module gets focus and correct bay',slots(p).get('L1')=='B2' and p.locator('[data-component-id=L1] .gb-handle').evaluate('e=>document.activeElement===e'))
    p.locator('.g24-bay[data-slot=B3]').click();d.locator('input[type=search]').press('Escape')
    chk('Dismissing uncommitted picker restores a specific bay',p.locator('.g24-bay[data-slot=B3]').evaluate('e=>document.activeElement===e') and len(slots(p))==1)
    p.locator('#palette [data-kind=dc-source] .gv-palette-arm').first.click()
    p.locator('.g24-bay[data-slot=B3]').click()
    chk('Full-height equipment rejected in a half-height bay',len(slots(p))==1 and 'half' in p.locator('#status').inner_text().lower(),p.locator('#status').inner_text())
def gestures(p):
    p.locator('#power-toggle').click();original=slots(p);leads=shaft(p);empty=p.locator('.g24-bay[data-slot=A2]')
    if empty.get_attribute('data-occupied')=='true':empty=p.locator('.g24-bay[data-occupied=false]').first
    code=empty.get_attribute('data-slot');target=empty.bounding_box()
    hd=p.locator('[data-component-id=R1] .gb-handle');src=hd.bounding_box()
    sx,sy=src['x']+src['width']*.45,src['y']+src['height']*.5
    tx,ty=target['x']+target['width']*.55,target['y']+target['height']*.56
    p.mouse.move(sx,sy);p.mouse.down();p.mouse.move(tx,ty,steps=10);p.mouse.up()
    chk('Real mouse drag moves wired R1 into the target bay',slots(p).get('R1')==code,(original,slots(p),code))
    chk('Drag re-routes SVG leads, circuit remains 6 V',leads!=shaft(p) and len(shaft(p))==6 and float(val(p))==6)
    scroll=board(p);r=scroll.bounding_box();x,y=r['x']+r['width']*.57,r['y']+r['height']*.58
    def pos():return scroll.evaluate('e=>[e.scrollLeft,e.scrollTop]')
    def geom():
       q=p.locator('.gb-paper').bounding_box();z=p.locator('.gb-paper').evaluate('e=>new DOMMatrix(getComputedStyle(e).transform).a')
       return z,(x-q['x'])/z,(y-q['y'])/z
    z0,wx,wy=geom();p.mouse.move(x,y);p.keyboard.down('Control');p.mouse.wheel(0,-160);p.keyboard.up('Control');p.wait_for_timeout(170)
    z1,wx1,wy1=geom();delta=max(abs(wx1-wx),abs(wy1-wy))*z1
    chk('Ctrl+wheel zoom holds pointer within two screen pixels',z1>z0 and delta<=2,(z0,z1,round(delta,3)))
    empty=p.locator('.g24-bay[data-occupied=false]').first
    empty.scroll_into_view_if_needed();bb=empty.bounding_box();x,y=bb['x']+bb['width']*.55,bb['y']+bb['height']*.54
    before=pos();parts=slots(p);p.mouse.move(x,y);p.mouse.down();p.mouse.move(x-45,y-26,steps=8);p.mouse.up();p.wait_for_timeout(80);after=pos()
    chk('Dragging an empty bay pans without opening the cabinet',after[0]-before[0]>=40 and after[1]-before[1]>=22 and slots(p)==parts and not p.locator('#g24-bay-picker').is_visible(),(before,after))
def commissioning(p):
    select(p,'commission');p.locator('#power-toggle').click()
    meter=lambda id:p.locator(f'[data-component-id={id}] .gb-digits').inner_text().strip()
    units=lambda id:p.locator(f'[data-component-id={id}] .gb-unit').inner_text().strip()
    values=[(meter(id),units(id)) for id in ('AM1','VM1','WM1')]
    chk('Fully wired commissioning scene: three independent readings',len(slots(p))==7 and len(shaft(p))==10 and values in [[('35','mA'),('22','V'),('770','mW')],[('35','mA'),('22','V'),('0.77','W')]],values)
    ss(p,'00-Commissioning')
    p.locator('[data-component-id=RL1] .gb-handle').click()
    cut=p.locator('.g24-cutaway[data-kind=load-bank]');cut.locator('summary').click()
    fig=cut.locator('figure span')
    chk('Load-bank cutaway is local embedded raster, not empty artwork',fig.evaluate("e=>getComputedStyle(e).backgroundImage.includes('data:image/webp;base64,')"))
    ss(p,'06-Equipment-Cutaway')
    p.locator('[data-component-id=RL1] [data-field=s3]').click()
    post=[(meter(id),units(id)) for id in ('AM1','VM1','WM1')]
    chk('Opening 1.1 kΩ branch reduces real current and power',post in [[('15','mA'),('22','V'),('330','mW')],[('15','mA'),('22','V'),('0.33','W')]],post)
    for lab,id,kind in [('motor22','M1','induction-motor'),('relay22','K1','relay-coil'),('divider','V1','dc-source')]:
       select(p,lab);dev=p.locator(f'.gb-module[data-kind={kind}]').first;dev.locator('.gb-handle').click()
       cut=p.locator(f'.g24-cutaway[data-kind={kind}]')
       if cut.get_attribute('open') is None:cut.locator('summary').click()
       pic=cut.locator('figure span')
       chk(f'{kind} inspector shows its embedded WebP cutaway',pic.is_visible() and pic.evaluate("e=>getComputedStyle(e).backgroundImage.includes('data:image/webp;base64,')"))
def phasor(p):
    select(p,'rc');p.locator('#power-toggle').click();entry(p,'Instruments',r'^Phasor analy').click()
    dlg=p.locator('#g24-phasor-dialog');ss(p,'07-Phasor');text=dlg.inner_text().replace('−','-')
    chk('Phasor window presents actual RC phase displacement',dlg.is_visible() and '-45' in text and '3.53' in text,text[-180:])
def carryover(p):
    for label,id,selector,form,needle in [
        ('Motor operating point','motor22','#g22-board-motor','#g22-motor-dialog','.motor22-readouts'),
        ('DC relay clamp capture','relay22','#g22-board-relay','#g22-relay-dialog','[data-r=threshold]')]:
        select(p,id);p.locator('#power-toggle').click();p.locator(selector).click();d=p.locator(form)
        if id=='relay22':d.locator('[data-r=compare]').click()
        z=d.locator(needle).inner_text(); chk(label+' works from a rack fixture',d.is_visible() and (('1,477' in z or '1477' in z) if id=='motor22' else '0.51' in z),z[:130]);p.keyboard.press('Escape')
def spectrum(p,tmp):
    import re,csv
    select(p,'rc');p.locator('#power-toggle').click();entry(p,'Instruments',r'^Spectrum analy').click()
    dlg=p.locator('dialog[open]').last
    if dlg.locator('[data-spectrum=acquire]').is_enabled():dlg.locator('[data-spectrum=acquire]').click()
    c=dlg.locator('[data-spectrum=channel]')
    c.select_option('B')
    if dlg.locator('[data-spectrum=acquire]').is_enabled():dlg.locator('[data-spectrum=acquire]').click()
    fund=dlg.locator('[data-spectrum=fundamental]').inner_text()
    chk('Spectrum fundamental of actual RC output is 3.536 V RMS',bool(re.search(r'3\.5(3[4-9]|4)',fund)),fund)
    with p.expect_download() as transfer:dlg.locator('[data-spectrum=csv]').click()
    fp=tmp/'spectrum.csv';transfer.value.save_as(fp);body=fp.read_text(encoding='utf-8-sig')
    chk('Spectrum export has numerical harmonic rows and voltage units',len(body.splitlines())>=10 and re.search(r'RMS',body,re.I) is not None,body[:126])
    ss(p,'05-Spectrum');p.keyboard.press('Escape')

def main():
    path=opt.html.resolve();sha=hashlib.sha256(path.read_bytes()).hexdigest()
    print('Artifact:',path.name,sha,flush=True)
    with tempfile.TemporaryDirectory(prefix='galvani24-audit-') as td,sync_playwright() as pw:
        tmp=Path(td);shutil.copy(path,tmp/'Bench.html');b=pw.chromium.launch(executable_path=opt.chrome,args=['--no-sandbox','--disable-dev-shm-usage'])
        for fn in (geo,menus,edits,layouts,measure,picker,gestures,carryover,spectrum,commissioning,phasor):
            if not opt.only or fn.__name__ in opt.only.split(','):run(b,fn,tmp,*((tmp,) if fn in (edits,spectrum) else ()))
        if not opt.only or 'mobile' in opt.only.split(','):
            for w in (320,390):run(b,mobile,tmp,w,w=w,h=844,touch=True)
        chk('No HTTP(S) requests or page/console errors',not errors and not network,errors+network)
        b.close()
    if opt.proof:(opt.proof/'rack24-results.json').write_text(json.dumps({'sha256':sha,'checks':report,'errors':errors,'http':network},indent=2)+'\n')
    print('Total:',sum(x['passed'] for x in report),'/',len(report));return int(not all(x['passed'] for x in report))
if __name__=='__main__':sys.exit(main())
