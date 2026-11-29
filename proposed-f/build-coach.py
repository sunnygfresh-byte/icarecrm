"""Build the approved Proposed F coach light preview, without changing locked sources.
The exact Revision 11 portal runs in its original iframe context. No live backend.
"""
from pathlib import Path
import argparse, json, hashlib
ROOT=Path(__file__).resolve().parent

def read(path): return (ROOT/path).read_text(encoding='utf-8')
def digest(value): return hashlib.sha256(value.encode('utf-8')).hexdigest()
def encode(value): return json.dumps(value, ensure_ascii=False, separators=(',', ':')).replace('<',r'\u003c')
def require(value, expected, name):
    if digest(value)!=expected: raise ValueError('Design lock mismatch: '+name)
    return value

def build(output):
    manifest=json.loads(read('design/manifest.json'))
    role=manifest['roles']['coach']
    html=read(role['shell'])
    for i, path in enumerate(role['styles']):
        marker=f'<!--LOCKED_STYLE_{i}-->'
        if html.count(marker)!=1: raise ValueError('Missing or duplicate '+marker)
        html=html.replace(marker,read(path),1)
    if html.count('/*LOCKED_RUNTIME*/')!=1: raise ValueError('Missing runtime marker')
    html=html.replace('/*LOCKED_RUNTIME*/',read(role['runtime']),1)
    require(html,role['sha256'],'coach portal')
    fixtures={name:json.loads(require(read(manifest['fixtures'][name]['path']),manifest['fixtures'][name]['sha256'],name)) for name in ('assets','coach-legacy','enhanced-logos')}
    assets=fixtures['assets']
    payload=dict(mode='light',role='coach',asset=assets['light'],legacy=fixtures['coach-legacy'],revised=True,proposal=True,grid8=True,polished=True,unified=True,global8=True,palette=True,flatModules=True,brandCards=True,logos=fixtures['enhanced-logos'],openCanvas=True,momentum=True,mobilePlan=True,preferences=True)
    frame=html.replace('__PAYLOAD__',encode(payload),1)
    # New outer shell only. Do not add any visible UI, styles or text inside the approved portal.
    # Inherited CSP prevents preview code and nested demo frames from calling production APIs.
    document='''<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta http-equiv="Content-Security-Policy" content="connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"><title>iCare Fitness — Proposed F · Coach · fictional preview</title><style>html,body{margin:0;width:100%;height:100%;overflow:hidden}iframe{display:block;border:0;width:100%;height:100%}</style></head><body><iframe id="portal" title="iCare coach portal — fictional preview" sandbox="allow-scripts allow-same-origin allow-forms allow-modals allow-downloads"></iframe><script>window.fCoachDemo=null;window.journeyState={23:true,25:true,27:false};const assets=__ASSETS__;window.fThemeAssets=mode=>assets[mode];document.getElementById('portal').srcdoc=__FRAME__;</script></body></html>'''
    document=document.replace('__ASSETS__',encode(assets),1).replace('__FRAME__',encode(frame),1)
    output=Path(output);output.parent.mkdir(parents=True,exist_ok=True);output.write_text(document,encoding='utf-8')
    print('Verified locked coach HTML and 3 original fixture hashes. Generated isolated light-default preview:',output)
    return document
if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--out',type=Path,default=ROOT/'dist/coach.html');build(parser.parse_args().out)
