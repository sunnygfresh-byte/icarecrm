"""Recover only hash-identical fixtures. Diagnose all missing inputs without publishing."""
import hashlib,json,re,sys,subprocess,zipfile
from pathlib import Path
root=Path(__file__).resolve().parents[1]
manifest=json.loads((root/'revision12/manifest.json').read_text())
out=Path(sys.argv[1]); out.mkdir(parents=True,exist_ok=False)
sources=[('compressed-preview',(root.parent/'public/index.html').read_text(encoding='utf-8'))]
with zipfile.ZipFile(sys.argv[2]) as z:
    for name in ('scoped-coach.html','approved-client.html'):
        sources.append((name,z.read(name).decode('utf-8')))
for name in ('coach.html','client.html','comparison-shell.html'):
    sources.append((name,(root/'revision12'/name).read_text(encoding='utf-8')))
fixtures=out/'fixtures'; fixtures.mkdir()
pattern=re.compile(r'<script\b(?=[^>]*\btype=["\']application/json["\'])(?=[^>]*\bid=["\']([^"\']+)["\'])[^>]*>(.*?)</script>',re.S|re.I)
# Search both outer JSON script payloads and decoded nested HTML. Never execute preview scripts.
pool=[]
for depth in range(3):
    next_sources=[]
    for label,source in sources:
        for match in pattern.finditer(source):
            tag,raw=match.groups()
            pool.append((label,tag,raw))
            try: decoded=json.loads(raw)
            except (ValueError,TypeError): continue
            if isinstance(decoded,str) and '<script' in decoded:
                next_sources.append((label+'/'+tag,decoded))
    sources=next_sources
def variants(raw):
    yield raw
    # Only reversible serialization variations; accept exclusively by known SHA-256.
    try: value=json.loads(raw)
    except (ValueError,TypeError): return
    for ascii_only in (True,False):
        for separators in ((',',':'),(', ',': ')):
            s=json.dumps(value,ensure_ascii=ascii_only,separators=separators)
            yield s
            yield s.replace('<',r'\u003c').replace('>',r'\u003e')
            yield s.replace('<',r'\u003C').replace('>',r'\u003E')
        if isinstance(value,str):
            yield value
missing=[]
for tag,digest in manifest['fixtures'].items():
    found=None
    for label,actual,raw in pool:
        if actual!=tag: continue
        for candidate in variants(raw):
            payload=candidate.encode('utf-8')
            if hashlib.sha256(payload).hexdigest()==digest:
                found=(label,payload);break
        if found:break
    if not found:
        print('MISSING exact fixture:',tag,flush=True);missing.append(tag);continue
    (fixtures/(tag+'.json')).write_bytes(found[1])
    print('PASS exact fixture:',tag,'from',found[0],flush=True)
if missing:
    print('BLOCKED: exact missing fixtures:',', '.join(missing),flush=True)
    raise SystemExit(1)
subprocess.run([sys.executable,str(root/'revision12/build.py'),'--fixtures',str(fixtures),'--out',str(out/'comparison.html')],check=True)
assert hashlib.sha256((out/'comparison.html').read_bytes()).hexdigest()==manifest['preview_sha256']
print('PASS exact locked Revision 12 baseline. This does NOT establish connected application parity.')
