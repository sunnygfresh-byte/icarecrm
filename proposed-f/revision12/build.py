from pathlib import Path
import json,hashlib,argparse
ROOT=Path(__file__).resolve().parent
m=json.loads((ROOT/'manifest.json').read_text())
def check(p,sha):
 b=p.read_bytes(); assert hashlib.sha256(b).hexdigest()==sha, str(p)+' checksum mismatch'; return b.decode()
def enc(s):return json.dumps(s,ensure_ascii=True).replace('<',r'\u003c').replace('>',r'\u003e')
p=argparse.ArgumentParser();p.add_argument('--fixtures',type=Path,default=ROOT.parent/'fixtures');p.add_argument('--out',type=Path,default=ROOT/'dist'/'comparison.html');a=p.parse_args()
s=check(ROOT/'comparison-shell.html',m['files']['comparison-shell.html'])
for tag,f in [('app','client.html'),('coach-app','coach.html')]:s=s.replace('__R12_'+tag+'__',enc(check(ROOT/f,m['files'][f])),1)
for tag,sha in m['fixtures'].items():s=s.replace('__R12_'+tag+'__',check(a.fixtures/(tag+'.json'),sha),1)
assert '__R12_' not in s
assert hashlib.sha256(s.encode()).hexdigest()==m['preview_sha256'],'assembled preview checksum mismatch'
a.out.parent.mkdir(parents=True,exist_ok=True);a.out.write_bytes(s.encode());print('Verified locked Revision 12 preview:',a.out)
