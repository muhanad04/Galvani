"""Verify preview legibility, overview and cache in the standalone app."""
import argparse
import hashlib
import json
from pathlib import Path
from playwright.sync_api import sync_playwright, expect


def board_file():
    components = []
    wires = []
    for i in range(1, 19):
        components.append(dict(id=f'R{i}', type='resistor', x=100 + 200 * ((i-1) % 6),
                               y=70 + 200 * ((i-1)//6), rotation=0, params={'resistance':1000}))
        if i > 1:
            wires.append(dict(id=f'W{i}', **{'from':{'id':f'R{i-1}','pin':'b'}, 'to':{'id':f'R{i}','pin':'a'}}))
    board = dict(name='Long resistor string', layout='free', components=components, wires=wires, mode='dc', frequency=50, power=False)
    return dict(format='project-galvani-board', version=2, board=board)


def verify(browser, html, proof, width, height):
    ctx=browser.new_context(offline=True, accept_downloads=True, viewport={'width':width,'height':height}, reduced_motion='reduce')
    page=ctx.new_page()
    page.set_default_timeout(30000)
    errors=[]; network=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('request',lambda r:network.append(r.url) if r.url.startswith(('http:', 'https:')) else None)
    page.goto(html.as_uri(),wait_until='domcontentloaded',timeout=90000)
    page.locator('#project-file').set_input_files({'name':'long.galvani.json','mimeType':'application/json','buffer':json.dumps(board_file()).encode()})
    expect(page.locator('#project-name')).to_have_value('Long resistor string')
    def open_drawing():
        page.locator('#m24-file').click()
        page.locator('[data-command="schematic"]').click()
        expect(page.locator('#g25-drawing')).to_be_visible()
    open_drawing()
    d=page.locator('#g25-drawing')
    stage=d.locator('.g25-draw-stage'); im=d.locator('.g25-sheet-image')
    im.evaluate('im=>im.decode()')
    expect(stage).to_have_attribute('data-readable','true')
    metrics=im.evaluate("""im=>{const r=im.getBoundingClientRect();
     const stage=im.parentElement;
     return {scale:Math.min(r.width/im.naturalWidth,r.height/im.naturalHeight),
             scrollHeight:stage.scrollHeight, stageHeight:stage.clientHeight,
             documentWidth:document.documentElement.scrollWidth};}""")
    assert metrics['scale']>=.99 and metrics['scrollHeight']>metrics['stageHeight'] and metrics['documentWidth']<=width, metrics
    print(f'PASS {width}px: labels at full scale with a scrolling diagram and no page overflow', flush=True)
    proof.mkdir(parents=True,exist_ok=True)
    page.evaluate('document.fonts.ready')
    if width>1000:
        page.screenshot(path=proof/'Galvani-2.6-readable-drawing.png',animations='disabled')
    d.get_by_role('button',name='Entire drawing').click()
    expect(stage).to_have_attribute('data-readable','false')
    d.get_by_role('button',name='Read labels').click()
    expect(stage).to_have_attribute('data-readable','true')
    print(f'PASS {width}px: entire drawing and return to readable preview',flush=True)
    print_image=d.locator('.g25-print-figure img').first
    assert d.locator('.g25-print-figure img').count()==2
    print_image.evaluate("e=>e.dataset.untouched='yes'")
    d.get_by_role('button',name='Close circuit drawing').click()
    open_drawing()
    expect(print_image).to_have_attribute('data-untouched','yes')
    d.locator('#g25-symbols').select_option('ansi')
    expect(print_image).not_to_have_attribute('data-untouched','yes')
    assert not errors and not network,(errors,network)
    print(f'PASS {width}px: unchanged drawings reuse print work; changed notation regenerates it',flush=True)
    ctx.close()


if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('html', type=Path); ap.add_argument('--chrome',required=True); ap.add_argument('--proof',type=Path,required=True)
    opt=ap.parse_args(); html=opt.html.resolve()
    with sync_playwright() as pw:
        b=pw.chromium.launch(executable_path=opt.chrome,headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
        print('SHA-256',hashlib.sha256(html.read_bytes()).hexdigest(), 'Chromium', b.version,flush=True)
        for width,height in [(1440,900),(390,844)]: verify(b,html,opt.proof,width,height)
        b.close()
