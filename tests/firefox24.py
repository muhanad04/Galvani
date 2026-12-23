"""Native Firefox WebDriver BiDi smoke checks, using a detached file and an offline proxy."""
from pathlib import Path
import asyncio,os,subprocess,tempfile,re,json,sys,shutil
from websockets import connect
src=Path(sys.argv[1]).resolve()
exe=os.environ.get('FIREFOX_BIN') or shutil.which('firefox')
if not exe:raise SystemExit('Set FIREFOX_BIN to a Firefox executable.')
async def test(ws,url):
 async with connect(ws+'/session',open_timeout=15,max_size=24*1024*1024) as w:
  seq=0
  async def call(op,**args):
   nonlocal seq
   seq+=1
   await w.send(json.dumps(dict(id=seq,method=op,params=args)))
   while True:
    r=json.loads(await asyncio.wait_for(w.recv(),35))
    if r.get('id')==seq:
     if r['type']=='error': raise RuntimeError(r)
     return r['result']
  caps=(await call('session.new',capabilities={'alwaysMatch':{}}))['capabilities']
  c=(await call('browsingContext.create',type='tab',background=False))['context']
  await call('browsingContext.setViewport',context=c,viewport={'width':1440,'height':1000})
  await call('browsingContext.navigate',context=c,url=url,wait='complete')
  async def js(e):
   d=await call('script.evaluate',target={'context':c},awaitPromise=True,resultOwnership='none',expression=e)
   assert d['type']=='success',d
   return d['result'].get('value')
  async def check(label,body):
   v=await js('(()=>{const $=s=>document.querySelector(s),N=s=>document.querySelectorAll(s).length,change=(s,val)=>{s.value=val;s.dispatchEvent(new Event("change",{bubbles:true}))};'+body+'})()');assert v,label;print('PASS',label,flush=True)
  await check('9 rack bays, 5 mounted modules and 6 physical leads','return N(".g24-bay")==9&&N(".gb-module")==5&&N(".gb-wire")==6')
  await check('six desktop groups','return [...document.querySelectorAll("[role=menubar] [aria-haspopup=menu]")].map(e=>e.textContent.trim()).join("|")==="File|Edit|View|Instruments|Tools|Help"')
  await check('divider at 6 volts','$("#power-toggle").click();return $("[data-component-id=VM1] .gb-digits").textContent.trim()==="6"')
  await check('keyboard rack swap preserves meter and leads','let dev=$("[data-component-id=R1]"),old=dev.dataset.slot;dev.querySelector(".gb-handle").dispatchEvent(new KeyboardEvent("keydown",{key:"ArrowRight",bubbles:true}));return dev.dataset.slot!==old && N(".gb-wire")===6 && $("[data-component-id=VM1] .gb-digits").textContent.trim()==="6"')
  await check('free view and return','change($("#g24-layout"),"free");if(!$(".g24-chassis")?.hidden&&$(".g24-bay").getClientRects().length>0)return false;change($("#g24-layout"),"rack");return N(".gb-wire")===6 && $(".g24-bay").getClientRects().length>0')
  await check('AC cutoff on physical scope and meter','change($("#exercise-select"),"rc");$("#power-toggle").click();return N(".gb-scope svg path")===2 && $("#instruments").textContent.includes("3.536")')
  await check('powered DC RC step captured','change($("#exercise-select"),"step23-rc");$("#power-toggle").click();$("#g23-board-step").click();let d=$("#g23-step-dialog");d.querySelector("[data-step=run]").click();let ok=d.open&&N(".gt23-trace")===2&&!d.querySelector("[data-step=csv]").disabled;d.close();return ok')
  await call('browsingContext.setViewport',context=c,viewport={'width':320,'height':720})
  await asyncio.sleep(.25)
  await check('320px page fits; layout and equipment still present','return document.documentElement.scrollWidth<=innerWidth+1 && N(".g24-bay")===9')
  print("Firefox "+caps['browserVersion']+" verified from a local file",flush=True)
with tempfile.TemporaryDirectory(prefix='galvani24-fx-') as t:
 p=Path(t);[(p/x).mkdir(0o700) for x in ('profile','cache','config','data','run')];shutil.copyfile(src,p/'Galvani.html')
 (p/'profile/user.js').write_text('user_pref("network.proxy.type", 1);user_pref("network.proxy.http", "127.0.0.1");user_pref("network.proxy.http_port", 1);user_pref("network.proxy.ssl", "127.0.0.1");user_pref("network.proxy.ssl_port", 1);')
 ff=subprocess.Popen([exe,'--no-remote','--profile',str(p/'profile'),'--remote-debugging-port','0','--headless','about:blank'],env=os.environ|dict(MOZ_HEADLESS='1',MOZ_DISABLE_CONTENT_SANDBOX='1',HOME=t,XDG_RUNTIME_DIR=str(p/'run'),XDG_CACHE_HOME=str(p/'cache'),XDG_CONFIG_HOME=str(p/'config'),XDG_DATA_HOME=str(p/'data')),stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True)
 try:
  for line in ff.stdout:
   if 'WebDriver BiDi listening' in line:
    asyncio.run(test(re.search(r'ws://[^\s]+',line).group(),(p/'Galvani.html').as_uri()));break
  else:raise RuntimeError('Firefox started without BiDi listener')
 finally:
  ff.terminate()
  try:ff.wait(5)
  except subprocess.TimeoutExpired:ff.kill();ff.wait()
