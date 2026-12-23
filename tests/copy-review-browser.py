"""Compare old/new Galvani copy in equivalent real, offline browser states.

Python Playwright; optional exact --before HTML for paired screenshots. Checks
visible writing, heading geometry, focus, meter invariants, and downloaded files.
"""
import argparse
import hashlib
import json
from pathlib import Path
import re
import runpy
import shutil
import tempfile

from playwright.sync_api import expect, sync_playwright

qa = runpy.run_path(str(Path(__file__).with_name('release29-browser.py')))
Workbench, Sweep = qa['Workbench'], qa['Sweep']
PHRASES = re.compile(
    r'(?im)^\s*(virtual lab\s*·\s*experiment|documentation|machines\s*/\s*01|'
    r'workbench instruments|patchboard inspection\s*·\s*physical connections)\s*$'
)


def rect(d):
    return d.evaluate("""d=>{const h=d.querySelector('header'), t=h?.querySelector('h2');
      if(!h||!t) return null;
      const a=h.getBoundingClientRect(),b=t.getBoundingClientRect(),
       after=[...h.querySelectorAll('p,span')].filter(x=>{const q=x.getBoundingClientRect();return q.height&&q.bottom<=b.top;});
      return {lead:+(b.top-a.top).toFixed(2),heading:+b.height.toFixed(2),height:+a.height.toFixed(2),
        previous:after.map(e=>e.textContent.trim()).filter(Boolean),title:t.textContent.trim()};
    }""")


def label_notes(d):
    return d.evaluate("""d=>[...d.querySelectorAll('button, [role=button], input, select')]
      .filter(e=>e.getBoundingClientRect().height>0)
      .filter(e=>!(e.getAttribute('aria-label')||e.innerText||e.title||e.labels?.length||
      e.getAttribute('aria-labelledby')))
      .map(e=>[e.tagName,e.id,e.className]).slice(0,12)""")


def titled(d):
    return d.get_by_role('heading',level=2).first


def modal(w,menu,command,selector):
    w.command(menu,command).click()
    d=w.p.locator(selector)
    expect(d).to_be_visible()
    return d


def send_away(w,d,menu,check):
    w.p.keyboard.press('Escape')
    expect(d).not_to_be_visible()
    tab=w.p.get_by_role('menubar').get_by_role('menuitem',name=menu,exact=True)
    check('Escape restores '+menu+' focus',tab.evaluate('e=>document.activeElement===e'))


def clean(w,d,phase,context,mode,check):
    text=d.inner_text()
    data=rect(d)
    if mode=='after':
        check(context+' has no old redundant heading copy',
              not PHRASES.search(text),data)
        check(context+' header does not reserve an orphan line above the title',
              data is not None and data['lead']<=32 and not [x for x in data['previous'] if re.match(r'(?i)^\s*(virtual lab|documentation|machines\s*/|workbench instruments|measurement notebook|electrical machines)',x)],data)
        check(context+' controls have visible or programmatic labels',not label_notes(d),label_notes(d))
    return {'heading':data,'text':text}


def snap(w,stage):
    # Actual native UI screenshot; no CSS substitutions or hidden controls.
    w.shot(stage)


def motor(w,mode,check):
    w.select('motor22');w.power()
    d=modal(w,'Instruments','motor','#g22-motor-dialog')
    expect(d.locator('input[name=lineV]')).to_have_value('400')
    expect(d.locator('input[name=frequency]')).to_have_value('50')
    d.locator('select[name=mode]').select_option('slip')
    op=d.locator('input[name=operating]');op.fill('4');op.press('Tab')
    readings=d.locator('.motor22-readouts')
    rotor=readings.get_by_text('Rotor speed',exact=True).locator('..').locator('dd').last.inner_text()
    speed=qa['helpers']['number'](rotor)
    check('Motor keeps 400 V, 50 Hz and 1,440 rpm at 4% slip',
          speed==1440 and 'rpm' in rotor and d.locator('.motor22-point').count()==1,rotor)
    info=clean(w,d,'motor','Motor',mode,check)
    snap(w,mode+'-motor')
    send_away(w,d,'Instruments',check)
    return info,speed


def run_shell(browser,html,proof,mode,check):
    w=Workbench(browser,html,proof,1536,1000)
    observations={}
    try:
        qa['load'](w,'ac3-delta','Three-phase unbalanced delta')
        before=qa['bench_view'](w)
        sweep=Sweep(w)
        observations['sweep']=clean(w,sweep.d,'sweep','Parameter sweep',mode,check)
        snap(w,mode+'-sweep-setup')
        if mode=='after':
            header=sweep.d.locator('.g29-header')
            check('Sweep title leads straight into setup, without an introductory paragraph',
                  header.inner_text().split()==['Parameter','sweep','Close'] and
                  header.locator('p').count()==0 and sweep.d.get_attribute('aria-describedby') is None,
                  header.inner_text())
            sweep.spacing.focus();w.p.keyboard.press('Tab')
            clear=sweep.d.get_by_role('button',name='Clear trace selection')
            expect(clear).to_be_focused()
            w.p.keyboard.press('Enter')
            power=sweep.d.locator('[data-trace-key="sum-watts"]')
            voltage=sweep.d.locator('[data-trace-key="VM1.V"]')
            check('Clear is keyboard reachable, focuses the first trace, and unlocks incompatible units',
                  power.evaluate('e=>document.activeElement===e') and not power.is_checked() and
                  voltage.is_enabled() and not sweep.run_button.is_enabled() and
                  sweep.d.get_by_text('Select a trace.',exact=True).is_visible())
            sweep.close();sweep=Sweep(w)
            check('An explicit empty selection survives reopening the unchanged bench',
                  sweep.d.locator('input[data-trace-key]:checked').count()==0 and not sweep.run_button.is_enabled())
            sweep.d.locator('[data-trace-key="VM1.V"]').press('Space')
            check('A voltage trace disables watts, and Clear permits choosing watts without losing setup',
                  not sweep.d.locator('[data-trace-key="sum-watts"]').is_enabled() and sweep.run_button.is_enabled())
            sweep.d.get_by_role('button',name='Clear trace selection').press('Space')
            sweep.d.locator('[data-trace-key="sum-watts"]').press('Space')
        sweep.run();result=sweep.results(mode+'-sweep')
        if mode=='after':
            plot=sweep.d.locator('.sweep29-chart');expect(plot).to_be_visible()
            check('The live plot omits the duplicate visible heading and keeps its name and actual samples',
                  plot.locator('text').filter(has_text=re.compile(r'^Parameter sweep$')).count()==0 and
                  plot.get_attribute('aria-label').startswith('Parameter sweep: ') and
                  plot.locator('[data-sample]').count()==13)
        watt=[p['readings'][0]['value'] for p in result['points']]
        check('Sweep still yields 21–84 W and retains W/V labels',
              len(watt)==13 and qa['close_to'](watt[0],21) and qa['close_to'](watt[-1],84)
              and result['traces'][0]['unit']=='W' and result['parameter']['unit']=='V')
        snap(w,mode+'-sweep')
        sweep.cursor.press('Home');c0=sweep.cursor.input_value();sweep.cursor.press('ArrowRight')
        check('Sweep sample cursor remains keyboard operable',
              float(sweep.cursor.input_value())==float(c0)+1 and sweep.cursor.evaluate('e=>document.activeElement===e'))
        sweep.start.fill('24');sweep.stop.fill('12');sweep.run_button.click()
        expect(sweep.status).to_contain_text(re.compile(r'stop|range|start|increasing',re.I))
        check('Invalid range keeps input and provides text on the affected field, not color alone',
              bool(sweep.status.inner_text().strip()) and sweep.stop.input_value()=='12'
              and sweep.stop.get_attribute('aria-invalid')=='true' and sweep.stop.evaluate('e=>document.activeElement===e'),
              sweep.status.inner_text())
        snap(w,mode+'-sweep-error')
        send_away(w,sweep.d,'Tools',check)
        check('Sweep leaves the existing project, power, lead count, dirty and undo states untouched',qa['bench_view'](w)==before)
        w.power()
        check('Real rack still displays 24 V and 36 W + 48 W',
              w.reading('VM1','Voltmeter')==24 and [w.reading('WM1'),w.reading('WM2')]==[36,48])
        d=modal(w,'File','schematic','#g25-drawing');d.locator('.g25-sheet-image').evaluate('im=>im.decode()')
        observations['drawing']=clean(w,d,'drawing','Circuit drawing',mode,check)
        f,suggested=w.record(d.locator('[data-draw-output=svg]'),mode+'-circuit.svg')
        boardSVG=f.read_text()
        check('Drawing still exports real SVG with 24 V and ABC source notation',
              suggested.endswith('.svg') and '24 V' in boardSVG and 'ABC' in boardSVG and '<metadata>' in boardSVG)
        snap(w,mode+'-drawing')
        send_away(w,d,'File',check)
        d=modal(w,'Tools','table','#g24-data-dialog')
        cap=d.locator('[data-record-readings]')
        expect(cap).to_be_enabled();cap.click()
        observations['notebook']=clean(w,d,'notebook','Data table',mode,check)
        cells=d.locator('table').first.inner_text()
        check('Notebook still captures signed active power and measurement units',
              bool(re.search(r'\b36\b',cells) and re.search(r'\b48\b',cells) and 'W' in cells),cells[:120])
        snap(w,mode+'-notebook')
        send_away(w,d,'Tools',check)
        saved=w.save(mode+'-delta.galvani.json')
        observations['motor'],speed=motor(w,mode,check)
        w.open_file(proof/(mode+'-delta.galvani.json'),'Three-phase unbalanced delta')
        check('Saved bench opens unpowered with all 14 patch leads intact',w.power_off() and w.p.locator('.gb-wire').count()==14)
        w.power()
        check('Reopened bench again reads 24 V and 36/48 W',
              w.reading('VM1','Voltmeter')==24 and [w.reading('WM1'),w.reading('WM2')]==[36,48])
        return {'surfaces':observations,'sweep_snapshot':result['board'],'sweep_config':result['config'],
                'sweep_points':result['points'],'bench':saved,'motor_rpm':speed}
    finally:
        issues=w.finish()
        check('No HTTP(S) requests or uncaught exceptions',not issues['network'] and not issues['errors'],issues)


def run_mobile(browser,html,proof,mode,check):
    context=browser.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,offline=True,reduced_motion='reduce')
    p=context.new_page()
    p.goto(html,wait_until='domcontentloaded',timeout=90000)
    expect(p.locator('#power-toggle')).to_be_visible()
    p.locator('#exercise-select').select_option('ac3-delta')
    tools=p.get_by_role('menubar').get_by_role('menuitem',name='Tools',exact=True)
    tools.tap()
    p.locator('[role=menu]:visible [data-command=parameter-sweep]').tap()
    d=p.locator('#g29-sweep-dialog')
    expect(d).to_be_visible()
    d.get_by_role('button',name=re.compile(r'^Run sweep$')).tap()
    expect(d.locator('#g29-result')).to_be_visible(timeout=60000)
    dims=d.evaluate("""d=>{const r=d.getBoundingClientRect();return{left:r.left,right:r.right,
       screen:innerWidth,page:document.documentElement.scrollWidth,scroll:d.scrollWidth,client:d.clientWidth};}""")
    check('390 px touch viewport has no modal or document sideways overflow',
          dims['left']>=-1 and dims['right']<=dims['screen']+1 and dims['page']<=dims['screen']+1 and dims['scroll']<=dims['client']+1,dims)
    if mode=='after':
        stage=d.get_by_role('region',name='Sweep plot')
        expect(stage.locator('svg')).to_be_visible()
        plot=stage.evaluate("""stage=>{const d=stage.closest('dialog'),box=d.getBoundingClientRect(),r=stage.getBoundingClientRect();
            return {scroll:d.scrollTop,top:r.top,bottom:r.bottom,windowTop:box.top,windowBottom:box.bottom};}""")
        check('A successful sweep on touch reveals the plot without a separate scroll',
              plot['scroll']>0 and plot['top']>=plot['windowTop']-1 and plot['bottom']<=plot['windowBottom']+1,plot)
    p.evaluate('document.fonts.ready')
    p.screenshot(path=proof/(mode+'-mobile.png'),animations='disabled')
    d.get_by_role('button',name=re.compile('Close parameter sweep',re.I)).tap()
    expect(d).not_to_be_visible()
    context.close()


def main():
    a=argparse.ArgumentParser(description=__doc__)
    a.add_argument('html',type=Path)
    a.add_argument('--before',type=Path)
    a.add_argument('--proof',type=Path,required=True)
    a.add_argument('--chrome',default='/tmp/chromium')
    o=a.parse_args();p=o.proof.resolve();p.mkdir(exist_ok=True,parents=True)
    paths={'after':o.html.resolve()}
    if o.before:paths={'before':o.before.resolve(),**paths}
    report={'artifacts':{k:hashlib.sha256(f.read_bytes()).hexdigest() for k,f in paths.items()},'checks':[]}
    tag=''
    def check(name,ok,detail=None):
        report['checks'].append({'state':tag,'check':name,'pass':bool(ok),'detail':detail})
        print(tag,'PASS' if ok else 'FAIL',name,'' if detail is None else str(detail)[:480],flush=True)
        assert ok,(tag,name,detail)
    try:
        with tempfile.TemporaryDirectory(prefix='galvani-copy-detached-') as t, sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=o.chrome,headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
            report['browser']=browser.version
            for tag,file in paths.items():
                target=Path(t)/(tag+' Galvani.html');shutil.copyfile(file,target)
                print(tag,'artifact',report['artifacts'][tag],flush=True)
                report[tag]=run_shell(browser,target.as_uri(),p,tag,check)
                run_mobile(browser,target.as_uri(),p,tag,check)
            if o.before:
                tag='comparison'
                for field in ('sweep_snapshot','sweep_config','sweep_points','bench','motor_rpm'):
                    check(field+' is identical before and after copy changes',report['before'][field]==report['after'][field])
                for surface in ('sweep','drawing','notebook','motor'):
                    old=report['before']['surfaces'][surface]['heading'];new=report['after']['surfaces'][surface]['heading']
                    check(surface+' title moves into reclaimed header space rather than leaving a blank row',
                          new['lead']<=old['lead']-5,{'before':old['lead'],'after':new['lead']})
            browser.close()
    finally:
        (p/'copy-review-results.json').write_text(json.dumps(report,indent=2)+'\n')
    print(len(report['checks']),'checks passed',flush=True)


if __name__=='__main__':
    main()
