from pathlib import Path
import json,hashlib,re,argparse
ROOT=Path(__file__).resolve().parent
p=argparse.ArgumentParser();p.add_argument('source',type=Path);p.add_argument('output',type=Path);a=p.parse_args()
s=a.source.read_text();expected='c1ac059bc18d09c3b6b289356800b91320c7a07e403360def7b99d172bed4289'
assert hashlib.sha256(s.encode()).hexdigest()==expected,'Not the approved R12 source; no modifications made'
def replace_script(s,key,func):
 pattern=r'(<script id="'+re.escape(key)+r'" type="application/json">)(.*?)(</script>)'
 m=re.search(pattern,s,re.S);assert m,key
 v=func(json.loads(m[2])); encoded=json.dumps(v,ensure_ascii=True).replace('<',r'\u003c').replace('>',r'\u003e');return s[:m.start(2)]+encoded+s[m.end(2):]
def add_js(html,name):
 assert '</body>' in html
 code=(ROOT/name).read_text();return html.replace('</body>', '<script>'+code+'</script></body>',1)
def coach_app(x):
 old="id==='messages'&&coach?'notes':id==='training'&&coach?'academy':id"
 assert x.count(old)==1;return x.replace(old,"id==='training'&&coach?'programs':id")
# V4 desktop-only client portrait adjustment; leave the locked R12 input unchanged.
def client_desktop_portrait(html):
 old='background-size:auto 100%;background-position:95% center;mask-image:'
 new='background-size:auto 100%;background-position:calc(95% - 16px) center;mask-image:'
 assert html.count(old)==1 and '@media(min-width:1200px){\nbody.proposal.client .hero.hybrid::before{' in html, 'Unexpected client portrait CSS'
 return html.replace(old,new,1)
s=replace_script(s,'app',client_desktop_portrait)
s=replace_script(s,'coach-app',coach_app)
s=replace_script(s,'coach-legacy',lambda x:add_js(x,'coach-bridge.js'))
s=replace_script(s,'legacy',lambda x:{k:(add_js(v,'client-bridge.js') if k.startswith('client') else v) for k,v in x.items()})
seed={'messages':[{'mine':False,'text':'Great consistency this week, Alex. Focus on steady technique today. You’re building a strong foundation.'}],'tasks':[],'nextTask':0,'client':None,'reviewed':False}
initial='window.r12Local='+json.dumps(seed,ensure_ascii=True)+';'
assert 'window.fCoachDemo=null;' in s
s=s.replace('window.fCoachDemo=null;',initial+'window.fCoachDemo=null;') # reset also resets shared state
s=s.replace('Approval-only preview · rebuilt from Revision 11 · fictional data','V4 module integration · fictional Alex Morgan only · memory-only; no live services')
s=s.replace('Left: unchanged Current F. Right: Momentum &amp; Journey F · Revision 11 with a transparent mobile header and compact control rows. Switch Portal, Module, Device and Appearance. Coach data is fictional and separate from client demo data. Offline approval preview only; no production changes.','Switch portals to test shared demo messages, check-ins and progress. Only the fictional Alex Morgan record is paired. Reset demo clears local state. No real data or services.')
# Integrated screens share one demo bus: prevent parallel comparison panels from overwriting data.
s=s.replace("let cfg=view==='revision'?", "let cfg=view==='revision'?")
s=s.replace('<option value="revision">Reference F vs. Revised Proposed F</option><option value="themes">Momentum &amp; Journey F · Light vs. dark</option><option value="ref">Reference vs. implementation</option>','').replace('<option value="original">Original live studio vs. redesign</option>','')
a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_text(s);print('Created',a.output)
