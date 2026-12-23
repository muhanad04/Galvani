"""Browser acceptance run against the offline release, with its actual downloads."""
import argparse
import os
from pathlib import Path
import json
from playwright.sync_api import sync_playwright, expect
from support import accept_dialogs

p=argparse.ArgumentParser()
p.add_argument('html',nargs='?',default=str(Path(__file__).resolve().parents[1]/'Open_Galvani.html'))
p.add_argument('--chrome',default=os.environ.get('CHROME_BIN'))
a=p.parse_args()
with sync_playwright() as pw:
    br=pw.chromium.launch(executable_path=a.chrome,args=['--no-sandbox'])
    for width in (390,1440):
        pg=br.new_page(viewport={'width':width,'height':880},accept_downloads=True)
        pg.set_default_timeout(7000)
        errors=[];net=[]
        pg.on('pageerror',lambda e:errors.append(str(e)))
        pg.on('request',lambda r:net.append(r.url) if r.url.startswith(('https:','http:')) else None)
        accept_dialogs(pg)
        pg.goto(Path(a.html).resolve().as_uri())
        area=pg.locator('#troubleshooting')
        area.locator('.gt-heading').click()
        exercise=area.get_by_label('Exercise',exact=True)
        mode=area.get_by_label('Mode',exact=True)
        start=area.get_by_role('button',name='Start exercise')
        power=pg.locator('#power-toggle')
        display=area.locator('.gt-reading')
        action=area.get_by_label('Proposed correction')
        apply=area.get_by_role('button',name='Apply correction')
        hint=area.get_by_role('button',name='Show hint')
        status=area.locator('[role=status]')
        for scenario,selection,wrong,right in (
            ('divider-zero','lead','VM1: 0 V','VM1: 6 V'),
            ('no-current','fuse','AM1: 0 A','AM1: 0.012 A'),
            ('unreadable-voltage','range','VM1: OL (over range)','VM1: 6 V'),
        ):
            exercise.select_option(scenario); start.click()
            expect(hint).to_be_hidden()
            power.click(); expect(display).to_have_text(wrong)
            area.get_by_role('button',name='Record readings').click()
            action.select_option(selection);apply.click()
            expect(status).to_contain_text('Turn off bench power')
            power.click();apply.click()
            if selection=='lead':
                expect(status).to_contain_text('Reconnect R1 B to R2 A')
                hit=pg.get_by_role('button',name='Lead W2 from',exact=False)
                hit.press('Delete')
                pg.locator('[data-component-id="R1"] [data-pin="b"]').press('Enter')
                pg.locator('[data-component-id="R2"] [data-pin="a"]').press('Enter')
                pg.locator('#undo').click()
                pg.locator('#undo').click()
                apply.click();expect(status).to_contain_text('Reconnect R1 B to R2 A')
                pg.locator('#redo').click()
                pg.locator('#redo').click()
                apply.click()
            expect(status).to_contain_text('Correction applied.')
            power.click();expect(display).to_have_text(right)
            area.get_by_role('button',name='Record readings').click()
        area.get_by_label('Session notes').fill('Compare range reading before and after.')
        with pg.expect_download() as job:
            area.get_by_role('button',name='Export session notes').click()
        notes=Path(job.value.path()).read_text()
        assert all(x in notes for x in ['Compare range reading','OL (over range)','VM1: 6 V'])
        exercise.select_option('no-current');mode.select_option('practice')
        with pg.expect_download() as job:
            area.locator('.gt-share summary').click()
            area.get_by_label('Instructions for the recipient (optional)',exact=True).fill('Compare both meter readings before making a correction.')
            area.get_by_role('button',name='Download exercise').click()
        config=Path(job.value.path())
        assert json.loads(config.read_text())['mode']=='practice'
        pg.locator('#project-file').set_input_files({'name':'share.galvani-exercise.json','mimeType':'application/json','buffer':config.read_bytes()})
        expect(area.locator('h3')).to_have_text('No current through the load')
        expect(hint).to_be_visible()
        expect(area.locator('.gt-guidance').first).to_have_text('Compare both meter readings before making a correction.')
        hint.click();expect(area.locator('.gt-guidance').last).to_contain_text('series path')
        assert pg.evaluate('document.documentElement.scrollWidth===innerWidth'),'page overflow'
        assert not errors and not net,(errors,net)
        print(f'PASS {width}px: all three challenge readings/corrections, captures, notes and shared Practice import')
    br.close()
