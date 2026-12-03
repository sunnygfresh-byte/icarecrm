"""Reconstruct the locked R12 baseline using only hash-matched fixtures. No deployment."""
import hashlib,json,re,sys,subprocess,zipfile
from pathlib import Path
root=Path(__file__).resolve().parents[1]
manifest=json.loads((root/'revision12/manifest.json').read_text())
out=Path(sys.argv[1]); out.mkdir(parents=True,exist_ok=False)
sources=[(root.parent/'public/index.html').read_text(encoding='utf-8')]
with zipfile.ZipFile(sys.argv[2]) as z:
    for name in ('scoped-coach.html','approved-client.html'):
        sources.append(z.read(name).decode('utf-8'))
fixtures=out/'fixtures'; fixtures.mkdir()
for tag,digest in manifest['fixtures'].items():
    matches=[]
    for source in sources:
        for hit in re.finditer(r'<script id="'+re.escape(tag)+r'" type="application/json">([\s\S]*?)</script>',source):
            payload=hit.group(1).encode('utf-8')
            if hashlib.sha256(payload).hexdigest()==digest: matches.append(payload)
    if not matches: raise SystemExit('Missing exact fixture: '+tag)
    (fixtures/(tag+'.json')).write_bytes(matches[0])
    print('PASS exact fixture:',tag,flush=True)
subprocess.run([sys.executable,str(root/'revision12/build.py'),'--fixtures',str(fixtures),'--out',str(out/'comparison.html')],check=True)
assert hashlib.sha256((out/'comparison.html').read_bytes()).hexdigest()==manifest['preview_sha256']
print('PASS exact locked Revision 12 baseline. This does NOT establish connected application parity.')
