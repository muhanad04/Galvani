"""Check the public Spectrum analyzer in the actual self-contained offline HTML.
Usage: CHROME_BIN=/path/to/chrome python tests/spectrum24-browser.py file.html [screenshot_directory]
"""
import csv,io,math,os,sys
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
from support import accept_dialogs
expected=Path(sys.argv[1]).resolve()
dest=Path(sys.argv[2]).resolve() if len(sys.argv)>2 else None
if dest:dest.mkdir(parents=True,exist_ok=True)
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROME_BIN'),args=['--no-sandbox'])
    context=browser.new_context(offline=True,viewport={'width':1440,'height':900},accept_downloads=True)
    page=context.new_page();page.set_default_timeout(5000);errors=[];network=[]
    page.on('pageerror',lambda e:errors.append(str(e)));page.on('request',lambda r:network.append(r.url) if r.url.startswith(('http:','https:')) else None)
    accept_dialogs(page)
    page.goto(expected.as_uri(),wait_until='domcontentloaded',timeout=30000)
    page.wait_for_selector('#exercise-select',state='attached');page.evaluate('document.fonts.ready')
    def exercise(name):
        page.select_option('#exercise-select',name)
        if page.get_attribute('#power-toggle','aria-pressed')!='true':page.locator('#power-toggle').click()
    def analyze():
        page.get_by_role('menuitem',name='Instruments',exact=True).click()
        page.locator('[data-command="spectrum"]').click()
        expect(page.locator('#spectrum24-dialog')).to_be_visible()
    def q(k):return page.locator('#spectrum24-dialog [data-spectrum='+k+']')
    def close():page.keyboard.press('Escape');expect(page.locator('#spectrum24-dialog')).to_have_count(0)
    def snapshot(name):
        if dest:page.screenshot(path=str(dest/(name+'.png')),animations='disabled')
    def csv_rows():
        with page.expect_download() as d:q('csv').click()
        return list(csv.reader(io.StringIO(Path(d.value.path()).read_text())))
    exercise('rc');analyze()
    expect(q('fundamental')).to_have_text('3.536 V')
    assert abs(float(q('thd').inner_text().strip('%'))-16.3282)<.01
    q('stimulus').select_option('sine');expect(q('thd')).to_have_text('0%')
    q('stimulus').select_option('square');q('channel').select_option('A');expect(q('fundamental')).to_have_text('5 V')
    q('orders').select_option('40')
    c=csv_rows();assert len(c)==41 and abs(float(c[3][4])-.52704627669)<1e-9
    q('channel').select_option('B');q('orders').select_option('15');q('bin').focus();q('bin').press('Home');q('bin').press('ArrowRight');q('bin').press('ArrowRight')
    expect(q('reading')).to_contain_text('0.527 V RMS');snapshot('spectrum-rc-harmonics')
    page.set_viewport_size({'width':390,'height':844});assert page.locator('#spectrum24-dialog').evaluate('(e)=>e.scrollWidth<=e.clientWidth+1')
    snapshot('spectrum-on-phone');close()
    page.set_viewport_size({'width':1440,'height':900});exercise('step23-rc');analyze()
    expect(q('thd')).to_have_count(0);expect(q('spacing')).to_have_text('199.6 Hz')
    q('window').select_option('rectangular');expect(q('enbw')).to_have_text('199.6 Hz')
    q('window').select_option('hann');expect(q('enbw')).to_have_text('299.4 Hz')
    c=csv_rows();assert len(c)==257 and c[0][2]=='AC_component_V_peak'
    # Ideal 10 V step, RC = 1 ms, 512 equally spaced samples on [0, 5 ms].
    expected_mean=math.fsum(10*(1-math.exp(-5*i/511)) for i in range(512))/512
    assert abs(float(c[1][5])-expected_mean)<2e-5
    q('duration').fill('8');expect(q('csv')).to_be_disabled();q('acquire').click();expect(q('csv')).to_be_enabled()
    snapshot('spectrum-rc-step');close()
    page.locator('#power-toggle').click();analyze();expect(q('csv')).to_be_disabled();expect(q('status')).to_contain_text('power')
    assert not errors and not network,(errors,network)
    print('PASS offline harmonic/step workflows: cutoff transfer and THD; sine; channel A/B; 40-order CSV; keyboard H3; phone fit; both FFT windows; 256 FFT-bin export; stale capture; power gate. No page errors or network requests.')
    browser.close()
