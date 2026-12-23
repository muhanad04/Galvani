#!/usr/bin/env python3
"""Build from an empty extraction, then run exact-artifact browser/format checks."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
VERSION = json.loads((ROOT/'package.json').read_text())['version'].rsplit('.',1)[0]

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--esbuild',help='esbuild 0.25.12 executable')
    p.add_argument('--chrome',help='Chromium or Chromium headless executable; omit to skip')
    p.add_argument('--firefox',help='native Firefox executable; omit to skip')
    p.add_argument('--ngspice',help='optional path to independent ngspice reference solver')
    p.add_argument('--tex',action='store_true',help='require pdfLaTeX for the text export check')
    p.add_argument('--reference',type=Path,help='optional 2.9 copy-revision HTML for paired 3.1 browser checks')
    p.add_argument('--proof',type=Path,required=True,help='new, empty destination for the report and logs')
    a=p.parse_args()
    if (a.tex or a.ngspice) and not a.chrome:
        p.error('--tex and --ngspice require --chrome')
    proof=a.proof.resolve()
    proof.mkdir(parents=True,exist_ok=False)
    app=ROOT/'delivery'/f'Open_Galvani_{VERSION}.html'
    source=ROOT/'delivery'/f'Galvani-{VERSION}-source.zip'
    report={'artifact':app.name,'sha256':None,'source':source.name,'source_sha256':None,'suites':{}}
    def update():
        (proof/'release-checks.json').write_text(json.dumps(report,indent=2)+'\n',encoding='utf-8')
    def run(label,cmd,env=None):
        with (proof/(label+'.log')).open('w',encoding='utf-8') as log:
            rc=subprocess.run(cmd,cwd=ROOT,stdout=log,stderr=subprocess.STDOUT,env=env).returncode
        report['suites'][label]={'status':'passed' if rc==0 else 'failed','exit_code':rc}
        print(report['suites'][label]['status'].upper(),label,flush=True)
        update()
        return rc==0
    def skip(label,reason):
        report['suites'][label]={'status':'skipped','reason':reason}
        print('SKIPPED',label,reason,flush=True)
        update()
    cmd=[sys.executable,'tools/pack.py','--verify']+(['--esbuild',a.esbuild] if a.esbuild else [])
    if not run('build-round-trip-and-node',cmd):
        return 1
    report['sha256']=hashlib.sha256(app.read_bytes()).hexdigest()
    report['source_sha256']=hashlib.sha256(source.read_bytes()).hexdigest()
    update()
    if a.chrome:
        prefix=[sys.executable]
        if a.reference:
            run('chromium-paired-3.1',prefix+['tests/release30-browser.py',str(app),'--chrome',a.chrome,'--reference',str(a.reference.resolve()),'--proof',str(proof/'interface-paired')])
        checks=[
          ('chromium-parameter-sweep','release29-browser.py',['--proof',str(proof/'parameter-sweep')]),
          ('chromium-three-phase','release28-browser.py',['--proof',str(proof/'three-phase')]),
          ('chromium-interface','ui27-browser.py',['--proof',str(proof/'interface')]),
          ('chromium-rack','rack24.py',['--proof',str(proof/'rack')]),
          ('chromium-drawing','drawing25-browser.py',['--proof',str(proof/'drawing')]+(['--tex'] if a.tex else [])),
          ('chromium-vector-print','print25-browser.py',['--proof',str(proof/'print')]),
          ('chromium-equipment','equipment-art25-browser.py',['--proof',str(proof/'equipment')]),
          ('chromium-preview','preview26-browser.py',['--proof',str(proof/'preview')]),
          ('chromium-operator','operator26-browser.py',['--proof',str(proof/'operator')]),
          ('chromium-physics','physics26-browser.py',['--proof',str(proof/'physics')]+(['--ngspice',a.ngspice] if a.ngspice else [])),

        ]
        for label,file,opts in checks:
            run(label,prefix+['tests/'+file,str(app),'--chrome',a.chrome]+opts)
        run('chromium-notebook',prefix+['tests/notebook26_browser.py',str(app),'--chromium',a.chrome,'--proof',str(proof/'notebook')])
    else:
        skip('chromium-artifact','supply --chrome')
    if not a.tex:
        skip('pdflatex','supply --tex to add actual TeX compilation to Chromium drawing checks')
    if not a.ngspice:
        skip('ngspice','supply --ngspice to add an external solver to the analytical physics comparison')
    if a.firefox:
        run('firefox-artifact',[sys.executable,'tests/firefox25.py',str(app)],dict(os.environ,FIREFOX_BIN=a.firefox))
    else:
        skip('firefox-artifact','supply --firefox')
    skip('safari-and-real-mobile','not automated by this check; do not infer those platforms from headless Chromium')
    return int(any(s['status']=='failed' for s in report['suites'].values()))

if __name__=='__main__':
    sys.exit(main())
