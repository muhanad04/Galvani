"""Check a real 64-module PDF from the same offline drawing UI used by a student."""
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright, expect
import argparse, json, shutil, re
import fitz
from support import accept_dialogs
ap=argparse.ArgumentParser();ap.add_argument("app",type=Path);ap.add_argument("--chrome");ap.add_argument("--proof",type=Path);a=ap.parse_args()
if a.proof:a.proof.mkdir(parents=True,exist_ok=True)
with TemporaryDirectory() as temp,sync_playwright() as pw:
    t=Path(temp);fp=t/'portable.html';shutil.copyfile(a.app,fp)
    cs=[dict(id=f'R{i+1}',type='resistor',x=(i%8)*80,y=(i//8)*60,rotation=0,params=dict(resistance=(i+1)*100)) for i in range(64)]
    board=dict(name='Cross-page reference',layout='free',components=cs,wires=[dict(id='W1',**{'from':dict(id='R1',pin='a'),'to':dict(id='R64',pin='b')})],mode='dc',frequency=50,power=False)
    bench=t/'dense.galvani.json';bench.write_text(json.dumps(dict(format='project-galvani-board',version=2,board=board)))
    browser=pw.chromium.launch(executable_path=a.chrome,headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
    page=browser.new_page(viewport={'width':1440,'height':900},offline=True)
    page.set_default_timeout(65000);accept_dialogs(page)
    page.goto(fp.as_uri(),wait_until='domcontentloaded',timeout=90000);page.locator('#m24-file').wait_for()
    with page.expect_file_chooser() as choice:page.locator('#open-project').click()
    choice.value.set_files(bench);expect(page.locator("#project-name")).to_have_value("Cross-page reference",timeout=65000)
    page.locator('#m24-file').click();page.locator('[data-command="schematic"]').click()
    d=page.locator('#g25-drawing')
    n=d.locator('.g25-print-figure img').count();assert n==6,n
    page.evaluate("Promise.all(Array.from(document.querySelectorAll('.g25-print-figure img'),i=>i.decode()))")
    page.emulate_media(media='print');p=t/'printed.pdf';page.pdf(path=str(p),format='A4',display_header_footer=False,margin=dict(top='12mm',right='12mm',bottom='12mm',left='12mm'))
    with fitz.open(p) as doc:
        assert len(doc)==6,len(doc)
        allids=[]
        for i,sheet in enumerate(doc):
            txt=sheet.get_text();ids=re.findall(r'(?m)^R([0-9]+)$',txt)
            assert 'Workbench commands' not in txt and 'Download SVG' not in txt and 'Bench power' not in txt,txt[:300]
            assert ('Circuit drawing ('+str(i+1)+' of 6)') in txt and 1<=len(ids)<=12,(i,txt[:600])
            assert len(sheet.get_drawings())>10,"vector drawings unexpectedly rasterized or missing"
            allids.extend(ids)
        assert sorted(map(int,allids))==list(range(1,65)),allids
        assert 'N01' in doc[0].get_text() and 'N01' in doc[-1].get_text()
    if a.proof:shutil.copyfile(p,a.proof/'Galvani-64-module-print.pdf')
    browser.close();print('PASS six genuine vector PDF pages, 64 distinct searchable reference designators; crossing-sheet net label retained; no bench chrome')
