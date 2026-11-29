from pathlib import Path
import sys,re,json,hashlib
root=Path(__file__).resolve().parent
m=json.loads((root/'design/manifest.json').read_text())
s=Path(sys.argv[1]).read_text(encoding='utf-8')
sha=lambda t:hashlib.sha256(t.encode('utf-8')).hexdigest()
if sha(s)!=m['source_sha256']: raise SystemExit('Wrong Revision 11 source hash. No files written.')
raw={x[1]:x[2] for x in re.finditer(r'<script id="([^"]+)" type="application/json">(.*?)</script>',s,re.S)}
for k,v in m['fixtures'].items():
 if sha(raw[k])!=v['sha256']:raise SystemExit('Fixture hash mismatch: '+k)
for k,v in m['fixtures'].items():
 p=root/v['path'];p.parent.mkdir(parents=True,exist_ok=True);p.write_text(raw[k],encoding='utf-8')
print('All six exact original fixtures restored.')
