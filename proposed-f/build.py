"""Rebuild locked Proposed F preview from exact Revision 11 components."""
from pathlib import Path
import hashlib,json,argparse
ROOT=Path(__file__).resolve().parent
sha=lambda s:hashlib.sha256(s.encode('utf-8')).hexdigest()
def read(p): return (ROOT/p).read_text(encoding='utf-8')
def encode(s): return json.dumps(s,ensure_ascii=False).replace('<',r'\u003c')
def build(out):
 m=json.loads(read('design/manifest.json')); outer=read('design/comparison-shell.html'); assert sha(outer)==m['comparison_shell_sha256']
 for role,r in m['roles'].items():
  h=read(r['shell'])
  for i,p in enumerate(r['styles']):
   token=f'<!--LOCKED_STYLE_{i}-->'; assert h.count(token)==1; h=h.replace(token,read(p),1)
  assert h.count('/*LOCKED_RUNTIME*/')==1;h=h.replace('/*LOCKED_RUNTIME*/',read(r['runtime']),1)
  assert sha(h)==r['sha256'],f'Design lock mismatch: {role}'
  tag='coach-app' if role=='coach' else 'app';outer=outer.replace('__LOCKED_JSON_'+tag+'__',encode(h),1)
 for tag,r in m['fixtures'].items():
  value=read(r['path']); assert sha(value)==r['sha256'],f'Fixture mismatch: {tag}';outer=outer.replace('__LOCKED_JSON_'+tag+'__',value,1)
 assert '__LOCKED_JSON_' not in outer
 out.mkdir(parents=True,exist_ok=True);(out/'comparison.html').write_text(outer,encoding='utf-8')
 print('Verified both locked portal source hashes and all six fixture hashes.')
 return outer
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--out',type=Path,default=ROOT/'dist');a=p.parse_args();build(a.out)
