"""Exercise the actual detached file, compare downloads to independently grouped patch leads.
Usage: python tests/drawing25-browser.py path/to/Bench.html --chrome /path/to/chromium --proof /tmp/evidence --tex
The optional --tex requires a working local pdfLaTeX with standalone and CircuiTikZ.
Do not point --proof or --examples at an untrusted folder: named samples are overwritten.
"""
import argparse,csv,hashlib,io,json,os,re,shutil,subprocess,tempfile,xml.etree.ElementTree as ET
from contextlib import contextmanager
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright,expect
from support import accept_dialogs
P=argparse.ArgumentParser(description=__doc__)
P.add_argument('html',type=Path);P.add_argument('--proof',type=Path,required=True);P.add_argument('--examples',type=Path);P.add_argument('--chrome',default=os.getenv('CHROME_BIN'));P.add_argument('--tex',action='store_true');P.add_argument('--only',default='')
opt=P.parse_args();proof=opt.proof.resolve();proof.mkdir(exist_ok=True,parents=True)
results=[];issues=[];http=[];NS='{http://www.w3.org/2000/svg}'
checks={g for g in opt.only.split(',') if g}
def ck(label,ok,detail=''):
    results.append(dict(label=label,passed=bool(ok),detail=str(detail)[:800]))
    print(('PASS' if ok else 'FAIL'),label,str(detail)[:300],flush=True)
def ss(page,name):page.screenshot(path=proof/('Galvani-2.5-'+name+'.png'),animations='disabled')
def modulePins(t):
    if t in ('dc-source','ac-source','ammeter','voltmeter'):return ['p','n']
    if t=='ground':return ['g']
    if t in ('resistor','inductor','capacitor','relay-coil','switch','load-bank'):return ['a','b']
    if t=='scope':return ['a+','a-','b+','b-']
    if t=='wattmeter':return ['i+','i-','v+','v-']
    if t in ('induction-motor','three-phase-source'):return ['a','b','c']
    raise AssertionError(t)
def parts(board):
    terms={(c['id'],a):set() for c in board['components'] for a in modulePins(c['type'])}
    def endpoint(w):return (w['id'],w['pin'])
    for w in board['wires']:
        a,b=endpoint(w['from']),endpoint(w['to']);terms[a].add(b);terms[b].add(a)
    todo=set(terms);out=[]
    while todo:
        visited={todo.pop()};queue=list(visited)
        while queue:
            for n in terms[queue.pop()]:
                if n not in visited:visited.add(n);todo.discard(n);queue.append(n)
        out.append(frozenset(visited))
    return frozenset(out)
def read_svg(path):
    root=ET.parse(path).getroot();assert root.tag==NS+'svg'
    meta=json.loads(root.find(NS+'metadata').text)
    return root,meta
def groups(meta):return frozenset(frozenset((t['id'],t['pin']) for t in n['terminals']) for n in meta['nets'])
def menu(p):return p.get_by_role('menubar').get_by_role('menuitem',name='File',exact=True)
def cmd(p,name):menu(p).click();return p.locator('[role=menu]').get_by_role('menuitem',name=re.compile(name,re.I)).first
def boardfile(p,path):
    with p.expect_download() as ev:cmd(p,r'^Save bench').click()
    ev.value.save_as(path);return json.loads(path.read_text())['board']
def drawing(p):
    menu(p).click();p.locator('[data-command=schematic]').click()
    d=p.locator('#g25-drawing');expect(d).to_be_visible()
    im=d.locator('.g25-sheet-image');im.evaluate('async i=>{if(!i.hidden)await i.decode()}')
    return d
def save(d,p,form,name):
    with p.expect_download(timeout=45000) as ev:d.locator('[data-draw-output="'+form+'"]').click()
    assert ev.value.suggested_filename.lower().endswith('.'+form)
    path=proof/(name+'.'+form);ev.value.save_as(path);return path
def pdf_compile(tex,label):
    if not opt.tex:return
    with tempfile.TemporaryDirectory(prefix='galvani25-compile-') as tmp:
        d=Path(tmp);q=d/'drawing.tex';shutil.copyfile(tex,q)
        cp=subprocess.run(['pdflatex','-no-shell-escape','-halt-on-error','-interaction=nonstopmode',q.name],cwd=d,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,timeout=150)
        ok=cp.returncode==0 and (d/'drawing.pdf').is_file()
        log=cp.stdout.decode('utf-8','replace')
        detail='compiled shell-escape off' if ok else log[-1500:]
        ck(label+': exported source compiles offline in pdfLaTeX',ok,detail)
        if ok:
            import fitz
            with fitz.open(d/'drawing.pdf') as f:
                assert len(f)==1 and f[0].rect.width>50 and f[0].rect.height>30
                assert len(f[0].get_drawings())>3
                if label=='divider':shutil.copyfile(d/'drawing.pdf',proof/'Galvani-2.5-Divider-CircuiTikZ.pdf')
def check_downloads(p,d,board,label,all_formats=False):
    name='Galvani-2.5-'+label;svg=save(d,p,'svg',name);tex=save(d,p,'tex',name)
    root,m=read_svg(svg);net=groups(m);desired=parts(board)
    ck(label+': all imported/exported pin partitions match physical wires',net==desired,str(sorted(sorted(x) for x in net)))
    cs={(x['id'],x['type']) for x in m['components']};ck(label+': no invented/missing modules',cs=={(c['id'],c['type']) for c in board['components']})
    tags={e.tag for e in root.iter()}
    clean=not (tags & {NS+x for x in ('script','image','foreignObject')}) and not any(k.lower().startswith('on') or k.split('}')[-1]=='href' for e in root.iter() for k in e.attrib)
    ck(label+': editable vector paths/text, no external image assets',clean and NS+'text' in tags and NS+'line' in tags)
    scheduled={}
    for line in tex.read_text().splitlines():
        if line.startswith('% net '):
            a,b=line[6:].split(' = ');scheduled[a]=frozenset(tuple(t.strip().split(':',1)) for t in b.split(','))
    ck(label+': LaTeX uses the same observed nets as SVG and bench',frozenset(scheduled.values())==net)
    ck(label+': visible net labels agree with SVG data',set(e.get('data-net') for e in root.iter() if e.get('data-net')).issubset({n['id'] for n in m['nets']}))
    if label in ('divider','rc','commission','renamed','unpatched'):pdf_compile(tex,label)
    if all_formats:
        png=save(d,p,'png',name)
        ck(label+': downloads do not claim a confirmed write location',not d.locator('.g25-draw-status').inner_text())
        with Image.open(png) as a:
            data=a.convert('L');ink=data.histogram();ck(label+': PNG has contrast, resolution and vector aspect ratio',max(a.size)>1600 and sum(ink[:185])>500 and abs(a.width/a.height-float(root.get('width'))/float(root.get('height')))<.01,(a.size,sum(ink[:185])))
        p.evaluate('()=>{window.oldPNG=HTMLCanvasElement.prototype.toBlob; HTMLCanvasElement.prototype.toBlob=function(fn){fn(null)}}')
        d.locator('[data-draw-output=png]').click()
        expect(d.get_by_role('status')).to_have_text('Could not export PNG. Try SVG.')
        p.evaluate('()=>{HTMLCanvasElement.prototype.toBlob=window.oldPNG}')
        # The print command routes to a local system dialog; verify the command requests it and print CSS prints only figure.
        p.evaluate('window.print=()=>{document.documentElement.dataset.requestedPrint="yes"}')
        d.locator('[data-draw-output=print]').click();expect(p.locator('html')).to_have_attribute('data-requested-print','yes')
        pp=proof/(name+'-print.pdf');p.pdf(path=pp,format='A4',print_background=True)
        import fitz
        with fitz.open(pp) as f:
            content=''.join(page.get_text() for page in f)
            ck(label+': print-to-PDF output is a single vector figure, without app controls',len(f)==1 and len(f[0].get_drawings())>3 and 'File Edit' not in content and 'Download SVG' not in content,(len(f),len(f[0].get_drawings())))
        if opt.examples:
            ex=opt.examples.resolve();ex.mkdir(exist_ok=True,parents=True)
            for a in (svg,tex):shutil.copyfile(a,ex/('voltage-divider'+a.suffix))
    return svg,m
def browser_page(b,url,w=1440,h=950):
    c=b.new_context(viewport=dict(width=w,height=h),accept_downloads=True,offline=True,reduced_motion='reduce')
    p=c.new_page();p.set_default_timeout(45000);p.set_default_navigation_timeout(90000)
    p.on('pageerror',lambda e:issues.append(str(e)))
    p.on('console',lambda e:issues.append(e.text) if e.type=='error' else None)
    p.on('request',lambda r:http.append(r.url) if r.url.startswith(('http:','https:')) else None)
    accept_dialogs(p)
    p.goto(url,wait_until='domcontentloaded');p.locator('.gb-module').first.wait_for();p.evaluate('document.fonts.ready')
    return p
def flag(group):return not checks or group in checks
def run():
    app=opt.html.resolve();digest=hashlib.sha256(app.read_bytes()).hexdigest();print('Artifact',digest,flush=True)
    with tempfile.TemporaryDirectory(prefix='galvani25-file-') as tmp,sync_playwright() as pw:
      t=Path(tmp);h=t/'Galvani.html';shutil.copyfile(app,h);url=h.as_uri()
      b=pw.chromium.launch(executable_path=opt.chrome,args=['--no-sandbox','--disable-dev-shm-usage'])
      try:
        for fixture,count in [('divider',3),('rc',3),('commission',5),('parallel',5)]:
          if not flag(fixture):continue
          p=browser_page(b,url)
          p.locator('#exercise-select').select_option(fixture)
          actual=boardfile(p,t/'saved.json')
          d=drawing(p)
          ck(fixture+': drawing opens with bench off',p.locator('#power-toggle').get_attribute('aria-pressed')=='false')
          svg,m=check_downloads(p,d,actual,fixture,fixture=='divider')
          ok=m['layout']=='circuit'
          ck(fixture+': honest routed loop or net-labelled general diagram',ok,m['layout'])
          ck(fixture+': number of wired nodes matches reference',sum(bool(n['patched']) for n in m['nets'])==count, str([(n['id'],len(n['terminals'])) for n in m['nets']]))
          if fixture in ('divider','commission','rc'):
            ss(p,{'divider':'01-Divider','rc':'02-RC-filter','commission':'03-Commissioning'}[fixture])
          if fixture=='divider':
            root,m=read_svg(svg);ck('divider: branch junction dots are visible on return and midpoint',len([e for e in root.iter(NS+'circle') if e.get('data-net') and e.get('fill')!='white'])>=3)
            d.locator('#g25-symbols').select_option('ansi');s2=save(d,p,'svg','Galvani-2.5-divider-ansi');other,m2=read_svg(s2)
            ck('IEC→US resistor geometry changes without repatching',len(list(root.iter(NS+'polygon')))>len(list(other.iter(NS+'polygon'))) and groups(m2)==groups(m))
            d.locator('.g25-zoom').click();ck('Actual-size toggle works',d.locator('.g25-zoom').get_attribute('aria-pressed')=='true')
            p.keyboard.press('Escape');ck('Escape restores focus to the File menu',not d.is_visible() and menu(p).evaluate('e=>e===document.activeElement'))
            p.locator('#power-toggle').click();ck('Drawing/export did not change the electrical circuit',float(p.locator('[data-component-id=VM1] .gb-digits').inner_text())==6)
            # A physical bay change is not an electrical change.
            p.locator('[data-component-id=R1] .gb-handle').press('ArrowRight')
            d=drawing(p);moved=save(d,p,'svg','Galvani-2.5-divider-moved')
            ck('Reracking part leaves exported circuit byte-identical',moved.read_bytes()==s2.read_bytes());p.keyboard.press('Escape')
          p.context.close()
        if flag('edge'):
          p=browser_page(b,url);q=t/'change.json';original=boardfile(p,q);raw=json.loads(q.read_text())
          raw['board']['name']='Coil & load 50% #1 {A_B} <test> '+chr(92)+'trace ~'
          raw['board']['wires']=[w for w in raw['board']['wires'] if not any(v['id']=='VM1' and v['pin']=='p' for v in (w['from'],w['to']))]
          q.write_text(json.dumps(raw))
          with p.expect_file_chooser() as f:cmd(p,r'^Open bench').click()
          f.value.set_files(str(q));expect(p.locator('#project-name')).to_have_value(raw['board']['name'])
          d=drawing(p);svg,m=check_downloads(p,d,raw['board'],'renamed')
          root,_=read_svg(svg);ck('Metacharacter-rich name remains literal SVG title',root.find(NS+'title').text==raw['board']['name'])
          ck('A genuinely unpatched VM1+ remains a singleton, not shorted/intentional NC',any(n['terminals']==[{'id':'VM1','pin':'p'}] and not n['patched'] for n in m['nets']))
          p.keyboard.press('Escape');p.locator('#exercise-select').select_option('empty');d=drawing(p)
          ck('Empty bench offers a next step and disables all four commands',all(d.locator('[data-draw-output='+x+']').is_disabled() for x in ('svg','tex','png','print')) and d.get_by_text('Add a module or open a bench file.').is_visible() and not d.locator('.g25-draw-bar').is_visible())
          # Deliberately unpatched free bench: every resistor must keep two independent open pins.
          fixture_count=28
          raw['board'].update(name='Floating device index',components=[dict(id='R'+str(i+1),type='resistor',x=120*(i%7),y=110*(i//7),rotation=0,params=dict(resistance=1000+i)) for i in range(fixture_count)],layout='free',wires=[])
          q.write_text(json.dumps(raw));p.keyboard.press('Escape')
          with p.expect_file_chooser() as fc:cmd(p,r'^Open bench').click()
          fc.value.set_files(str(q));expect(p.locator('#project-name')).to_have_value('Floating device index')
          d=drawing(p);svg,m=check_downloads(p,d,raw['board'],'floating')
          ck('28 floating devices produce 56 distinct open nodes without fabricated contacts',len(m['nets'])==56 and all(len(n['terminals'])==1 for n in m['nets']) and m['layout']=='net-labels')
          qpdf=proof/'Galvani-2.5-floating-print.pdf';p.pdf(path=qpdf,format='A4',print_background=True)
          import fitz
          with fitz.open(qpdf) as dossier:
            ck('Long terminal diagram paginates instead of shrinking to unreadable single sheet',len(dossier)==3 and all(len(sh.get_drawings())>10 for sh in dossier),len(dossier))
          p.context.close()
        if flag('phone'):
          for w in (320,390):
            p=browser_page(b,url,w,844);d=drawing(p)
            ck(str(w)+'px drawer fits screen without document overflow',p.evaluate('document.documentElement.scrollWidth<=innerWidth+1') and d.evaluate('el=>{let b=el.getBoundingClientRect();return b.left>=0 && b.right<=innerWidth+1 && el.scrollWidth<=el.clientWidth+1}'))
            d.locator('[data-draw-output=tex]').scroll_into_view_if_needed()
            ck(str(w)+'px export can be reached',d.locator('[data-draw-output=tex]').evaluate('e=>{let b=e.getBoundingClientRect();return b.bottom<=innerHeight+1 && b.top>=0}'))
            if w==390:ss(p,'05-Phone')
            p.context.close()
        if flag('art'):
          p=browser_page(b,url);p.locator('#exercise-select').select_option('commission');p.locator('#power-toggle').click()
          p.locator('[data-component-id=RL1] .gb-handle').click();cut=p.locator('.g24-cutaway[data-kind=load-bank]');cut.locator('summary').click()
          cut.get_by_role('button',name='Open equipment plate').click();d=p.locator('#g25-equipment-plate');pic=d.locator('.ge25-plate-art')
          img=pic.evaluate('e=>getComputedStyle(e).backgroundImage');ck('Construction plate is embedded offline',len(img)>1000 and 'data:image/webp' in img)
          d.get_by_role('button',name='Overview').click();ext=pic.evaluate('e=>getComputedStyle(e).backgroundImage')
          ck('Construction and overview are distinct original pictures',len(ext)>1000 and ext!=img)
          d.get_by_role('button',name='Parts',exact=True).click();ss(p,'04-Equipment-Plate')
          p.keyboard.press('Escape');p.locator('[data-component-id=RL1] [data-field=s3]').click()
          ck('Returning from equipment plate leaves 22 V load bank operable',p.locator('[data-component-id=AM1] .gb-digits').inner_text().strip()=='15')
          p.context.close()
      finally:b.close()
    ck('No http(s) requests, page errors or console errors during detached tests',not http and not issues,{'http':http,'errors':issues})
    return digest
if __name__=='__main__':
    digest=''
    try:digest=run()
    except Exception as e:
        import traceback;traceback.print_exc();ck('Browser run completed',False,repr(e))
    (proof/'drawing25-qa.json').write_text(json.dumps({'sha256':digest or hashlib.sha256(opt.html.read_bytes()).hexdigest(),'checks':results,'http':http,'issues':issues},indent=2))
    print(sum(a['passed'] for a in results),'/',len(results),'passed',flush=True)
    raise SystemExit(any(not a['passed'] for a in results))
