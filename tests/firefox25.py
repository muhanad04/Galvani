"""Exercise the offline circuit-drawing and ordinary bench in native Firefox (BiDi).

Usage: FIREFOX_BIN=/path/to/firefox python3 tests/firefox25.py Open_Galvani.html
Requires Python websockets. Use drawing25-browser.py for button downloads and print.
"""
import asyncio
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile

from websockets import connect


async def exercise(endpoint, app):
    async with connect(endpoint + '/session', open_timeout=35, max_size=12*1024*1024) as sock:
        seq = 0

        async def call(name, **args):
            nonlocal seq
            seq += 1
            await sock.send(json.dumps({'id':seq,'method':name,'params':args}))
            while True:
                reply = json.loads(await asyncio.wait_for(sock.recv(), 60))
                if reply.get('id') != seq:
                    continue
                if reply['type'] != 'success':
                    raise RuntimeError(reply)
                return reply['result']

        caps = (await call('session.new', capabilities={'alwaysMatch':{}}))['capabilities']
        ctx = (await call('browsingContext.create', type='tab', background=False))['context']
        await call('browsingContext.setViewport', context=ctx, viewport={'width':1400,'height':900})
        await call('browsingContext.navigate',context=ctx,url=app.as_uri(),wait='complete')
        preamble = '''const $=s=>document.querySelector(s), $$=s=>Array.from(document.querySelectorAll(s));
          const file=()=>$$('[role=menubar] [aria-haspopup=menu]').find(x=>x.textContent.trim()==='File');
          const d=$('#g25-drawing'),im=$('.g25-sheet-image');
          const flip=(el,v)=>{el.value=v;el.dispatchEvent(new Event('change',{bubbles:true}))};
          const open=()=>{file().click();$('[data-command=schematic]').click()};
          const read=()=>{const text=decodeURIComponent(im.src.slice(im.src.indexOf(',')+1));const doc=new DOMParser().parseFromString(text,'image/svg+xml');return JSON.parse(doc.querySelector('metadata').textContent)};
        '''
        passed = 0
        async def check(name, statement):
            nonlocal passed
            r=await call('script.evaluate',target={'context':ctx},awaitPromise=True,resultOwnership='none',expression='(async()=>{'+preamble+statement+'})()')
            if r.get('type')!='success' or r['result'].get('value') is not True:raise AssertionError((name,r))
            print('PASS',name,flush=True);passed+=1
        await check('3×3 rack has five mounted instruments and six patch leads',"return $$('.g24-bay').length===9 && $$('.gb-module').length===5 && $$('.gb-wire').length===6")
        await check('six standard menus intact',"return $$('[role=menubar] [aria-haspopup=menu]').map(x=>x.textContent.trim()).join('|')==='File|Edit|View|Instruments|Tools|Help'")
        await check('File menu opens drawing without power; renders actual embedded vector',"open();await im.decode();return d.open && im.naturalWidth>400 && im.naturalHeight>200 && read().layout==='circuit' && $('#power-toggle').getAttribute('aria-pressed')==='false'")
        await check('divider has three and only three nodes; actual resistor pins and common meter polarity',"const groups=read().nets.map(n=>n.terminals.map(t=>t.id+'.'+t.pin).sort().join(',')).sort();return groups.join('|')===['R1.a,V1.p','R1.b,R2.a,VM1.p','GND1.g,R2.b,V1.n,VM1.n'].sort().join('|')")
        await check('changing resistor notation works without altering nodes',"const before=im.src,n0=JSON.stringify(read().nets);flip($('#g25-symbols'),'ansi');await im.decode();return im.src!==before && read().notation==='ansi' && n0===JSON.stringify(read().nets)")
        await check('actual size and all four output actions available',"$('.g25-zoom').click();return $('.g25-zoom').getAttribute('aria-pressed')==='true' && $$('[data-draw-output]').length===4 && $$('[data-draw-output]').every(x=>!x.disabled)")
        await check('native dialog closes and returns focus to File',"d.querySelector('.g25-close').click();await new Promise(r=>setTimeout(r,80));return !d.open && document.activeElement===file()")
        await check('bench still measures 6 V after export; moving a rack module preserves leads',"$('#power-toggle').click();const e=$('[data-component-id=R1]'),slot=e.dataset.slot;e.querySelector('.gb-handle').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));return e.dataset.slot!==slot && $$('.gb-wire').length===6 && $('[data-component-id=VM1] .gb-digits').textContent.trim()==='6'")
        # A new tab at the same file path can inherit the 2.6 draft. Use a fresh
        # user context for the independent stock fixture rather than bypass prompts.
        clean=(await call('browser.createUserContext'))['userContext']
        ctx=(await call('browsingContext.create',type='tab',background=False,userContext=clean))['context']
        await call('browsingContext.navigate',context=ctx,url=app.as_uri(),wait='complete')
        await check('RC instrument still reads 3.536 V and its four scope jacks export separately',"flip($('#exercise-select'),'rc');$('#power-toggle').click();const valid=$('#instruments').textContent.includes('3.536') && $$('.gb-scope svg path').length===2;open();await im.decode(); const osc=read().components.find(c=>c.type==='scope');const ok=valid && new Set(osc.pins.map(p=>p.id)).size===4 && read().nets.length===3;return ok || JSON.stringify({readout:$('#instruments').textContent.slice(0,500),traces:$$('.gb-scope svg path').length,osc,nets:read().nets.length,powered:$('#power-toggle').getAttribute('aria-pressed')})")
        await call('browsingContext.setViewport',context=ctx,viewport={'width':320,'height':700})
        await check('320 px dialog fits; LaTeX button can be reached without horizontal scroll',"const btn=d.querySelector('[data-draw-output=tex]');btn.scrollIntoView({block:'center'});await new Promise(r=>setTimeout(r,180));const box=d.getBoundingClientRect(),b=btn.getBoundingClientRect();return document.documentElement.scrollWidth <= innerWidth+1 && d.scrollWidth <= d.clientWidth+1 && box.right <= innerWidth+1 && b.top>=0 && b.bottom<=innerHeight+1")
        print(f'Firefox {caps["browserVersion"]}: {passed}/{passed} offline drawing+bench checks.',flush=True)


if __name__=='__main__':
    exe=os.getenv('FIREFOX_BIN') or shutil.which('firefox')
    if not exe:raise SystemExit('Set FIREFOX_BIN to a Firefox executable.')
    with tempfile.TemporaryDirectory(prefix='galvani25-firefox-') as t:
        p=Path(t);app=p/'Open_Galvani.html';shutil.copyfile(Path(sys.argv[1]).resolve(),app)
        for f in ('profile','cache','config','data','run'):(p/f).mkdir(mode=0o700)
        (p/'profile'/'user.js').write_text('user_pref("network.proxy.type", 1); user_pref("network.proxy.http", "127.0.0.1"); user_pref("network.proxy.http_port", 1); user_pref("network.proxy.ssl", "127.0.0.1"); user_pref("network.proxy.ssl_port", 1);')
        env=os.environ|{'MOZ_HEADLESS':'1','MOZ_DISABLE_CONTENT_SANDBOX':'1','HOME':t,'XDG_RUNTIME_DIR':str(p/'run'),'XDG_CACHE_HOME':str(p/'cache'),'XDG_CONFIG_HOME':str(p/'config'),'XDG_DATA_HOME':str(p/'data')}
        ff=subprocess.Popen([exe,'--no-remote','--profile',str(p/'profile'),'--remote-debugging-port','0','--headless','about:blank'],env=env,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True)
        try:
            for line in ff.stdout:
                if 'WebDriver BiDi listening' in line:
                    asyncio.run(exercise(re.search(r'ws://[^\s]+',line).group(),app));break
            else:raise RuntimeError('Firefox did not advertise WebDriver BiDi')
        finally:
            ff.terminate()
            try: ff.wait(7)
            except subprocess.TimeoutExpired: ff.kill();ff.wait()
