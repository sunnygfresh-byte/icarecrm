#!/usr/bin/env python3
"""A19: local-only exact release coordinator. Never activates rules or deploys.
Prepare is read-only against live providers. Verify requires separate explicit
synthetic write authorization and an already-reviewed, active candidate.
"""
import argparse,base64,getpass,importlib.util,json,os,re,subprocess,sys,tempfile,time,urllib.parse,urllib.request,urllib.error,warnings
from pathlib import Path
HERE=Path(__file__).resolve().parent
def load(path,name):
    spec=importlib.util.spec_from_file_location(name,path);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
a18=load(HERE/"r12-a18-operator.py","a18")
SOURCE=a18.SOURCE
PROJECT="icare-beta-v4"
ROLES=("coachA","coachB","clientA","clientB")
CF=("CLOUDFLARE_ACCOUNT_ID","CLOUDFLARE_API_TOKEN")
MEDIA=("CLOUDINARY_CLOUD_NAME","CLOUDINARY_API_KEY","CLOUDINARY_API_SECRET")
A18_SPEC=(47489010126,"5a2fd2793cf4426f5c0686cff15559d2a1b603df","v4-r12-a18-live-acceptance",".github/workflows/r12-a18-live-acceptance.yml",{"A15 A16 A17 checkpoint integrity and owner policy","Read-only preflight, exact package, resume and recovery safeguards"},{15919905927:"sha256:4c885e53d4ad1e206e0401930db4b70810f3621908bc335bf192c863b49103bc"})
def need(ok,msg):
    if not ok:raise ValueError(msg)
def check_chain():
    result=a18.verify_chain()
    root="actions/runs/"+str(A18_SPEC[0])
    gh=a18.proof.gh
    result.append(a18.checkpoint(A18_SPEC,gh(root),gh(root+"/jobs")["jobs"],gh(root+"/artifacts?per_page=100")["artifacts"]))
    return result
def safe_id(x):return isinstance(x,str) and re.fullmatch(r"synthetic-[A-Za-z0-9_-]{1,89}",x) is not None
def claims(token,now=None):
    need(isinstance(token,str) and re.fullmatch(r"[\w.-]{1,4096}",token),"Malformed Firebase ID token")
    parts=token.split(".");need(len(parts)==3,"Malformed ID token")
    c=json.loads(base64.urlsafe_b64decode(parts[1]+"="*((-len(parts[1]))%4)))
    now=int(time.time()) if now is None else now
    need(c.get("aud")==PROJECT and c.get("iss")=="https://securetoken.google.com/"+PROJECT and c.get("email_verified") is True and safe_id(c.get("sub")),"Dedicated verified synthetic identity required")
    need(isinstance(c.get("exp"),int) and c["exp"]>now+120 and isinstance(c.get("auth_time"),int) and c["auth_time"]<=now,"Token is expired or too short-lived")
    return c["sub"]
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):return None
def request_json(url,method="GET",payload=None,token=None):
    # Only exact Google endpoints constructed below. No redirects, response body
    # logging, credential URLs except Firebase public web key, or disk persistence.
    u=urllib.parse.urlsplit(url)
    need(u.scheme=="https" and u.hostname in {"identitytoolkit.googleapis.com","firestore.googleapis.com"} and u.port in (None,443) and not u.username and not u.password,"Unexpected endpoint")
    headers={"Accept":"application/json"}
    if token:headers["Authorization"]="Bearer "+token
    data=None
    if payload is not None:
        data=json.dumps(payload).encode();headers["Content-Type"]="application/json"
    req=urllib.request.Request(url,data=data,headers=headers,method=method)
    try:
        with urllib.request.build_opener(NoRedirect()).open(req,timeout=20) as r:
            raw=r.read(1_000_001)
            need(len(raw)<=1_000_000,"Unexpected provider response size")
            return json.loads(raw)
    except urllib.error.HTTPError as e:
        raise ValueError("Provider request blocked (HTTP "+str(e.code)+")") from None
def signin(key,email,password):
    need(re.fullmatch(r"AIza[A-Za-z0-9_-]{20,60}",key) is not None,"Invalid beta web key")
    r=request_json("https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?"+urllib.parse.urlencode({"key":key}),"POST",{"email":email,"password":password,"returnSecureToken":True})
    token=r.get("idToken");uid=claims(token)
    need(r.get("localId")==uid,"Firebase response UID mismatch")
    return token,uid
def read_doc(token,path):
    # Path components validated by callers; no arbitrary collection query.
    need(all(re.fullmatch(r"[A-Za-z0-9_-]+",p) for p in path.split("/")),"Unsafe synthetic record path")
    return request_json("https://firestore.googleapis.com/v1/projects/"+PROJECT+"/databases/(default)/documents/"+path,token=token).get("fields",{})
def field(row,k):return row.get(k,{}).get("stringValue")
def identity(token,uid,role):
    doc=read_doc(token,"icareV4Identities/"+uid)
    tenant=field(doc,"tenantId")
    need(field(doc,"role")==role and field(doc,"status")=="active" and safe_id(tenant),"Synthetic account membership mismatch")
    actor={"uid":uid,"tenant":tenant,"role":role}
    if role=="client":
        account=read_doc(token,"icareV4Tenants/"+tenant+"/accounts/"+uid)
        cid=field(account,"clientId")
        need(safe_id(cid) and field(account,"uid")==uid and field(account,"status")=="active","Synthetic client mapping mismatch")
        reverse=read_doc(token,"icareV4Tenants/"+tenant+"/clientAccountIndex/"+cid)
        need(field(reverse,"clientId")==cid and field(reverse,"uid")==uid,"Synthetic reciprocal mapping mismatch")
        profile=read_doc(token,"icareV4Tenants/"+tenant+"/clients/"+cid+"/profile/current")
        need(field(profile,"clientId")==cid and re.match(r"^Synthetic\b",field(profile,"displayName") or "",re.I),"Synthetic fixture profile required")
        actor["cid"]=cid
    return actor
def validate_actors(a):
    need(set(a)==set(ROLES),"Four synthetic accounts required")
    for name,actor in a.items():
        need(safe_id(actor.get("uid")) and safe_id(actor.get("tenant")) and actor.get("role")==("coach" if name.startswith("coach") else "client"),"Unexpected synthetic identity")
        if name.startswith("client"):need(safe_id(actor.get("cid")),"Unexpected client ID")
    need(len({x["uid"] for x in a.values()})==4,"Four distinct identities required")
    need(a["coachA"]["tenant"]==a["clientA"]["tenant"] and a["coachB"]["tenant"]==a["clientB"]["tenant"] and a["coachA"]["tenant"]!=a["coachB"]["tenant"] and a["clientA"]["cid"]!=a["clientB"]["cid"],"Two distinct synthetic tenants required")
def hidden(prompt):
    with warnings.catch_warnings():
        warnings.simplefilter("error",getpass.GetPassWarning)
        value=getpass.getpass(prompt)
    need(bool(value.strip()),"Required local credential missing")
    return value
def local_env(required):
    env=os.environ.copy()
    for name in required:
        if not env.get(name):env[name]=hidden(name+" (local only): ")
    need(re.fullmatch(r"[a-f0-9]{32}",env.get("CLOUDFLARE_ACCOUNT_ID","")) is not None,"Invalid Cloudflare account ID")
    return env
def collect(config):
    need(config.get("projectId")==PROJECT and config.get("authDomain")==PROJECT+".firebaseapp.com","Wrong Firebase project")
    tokens={};actors={};browser={}
    for role in ROLES:
        print("Sign in to dedicated synthetic "+role+" locally (not a personal or customer account).",flush=True)
        email=input("Synthetic email: ").strip();need(0<len(email)<=320 and "@" in email,"Valid synthetic email required")
        password=hidden("Synthetic password: ")
        token,uid=signin(config["apiKey"],email,password)
        actor=identity(token,uid,"coach" if role.startswith("coach") else "client")
        tokens[role]=token;actors[role]=actor
        if role in ("coachA","clientA"):browser["coach" if role.startswith("coach") else "client"]={"email":email,"password":password}
        del password
    validate_actors(actors)
    browser["clientId"]=actors["clientA"]["cid"]
    return {"tokens":tokens,"browser":browser}
def invoke(action,root,out,extra=(),env=None,payload=None):
    cmd=[sys.executable,str(HERE/"r12-a18-operator.py"),action,"--tested",str(root),"--out",str(out),*extra]
    r=subprocess.run(cmd,env=env,input=payload,cwd=root)
    return r.returncode
def fresh_rules(root,out,expected):
    # This independent read is read-only and happens before collecting synthetic
    # credentials, preventing writes on stale or unauthorized rule revisions.
    with tempfile.TemporaryDirectory(prefix="a19-rules-",dir=out) as t:
        p=Path(t)
        subprocess.run(["node",str(HERE/"r12-a17-live-rules.mjs"),"READ-ONLY-A17",str(root),str(p)],cwd=root,check=True)
        e=json.loads((p/"a17-live-rules.HOLD.json").read_text())
        a18.p17.check_live_rules(p,e)
        need(e["activeRulesSHA256"]==expected,"Exact reviewed candidate rules not active. Owner authorization and recovery review required; no rules changed.")
def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("action",choices=["checkpoints","prepare","status","verify-all","owner-dossier"])
    p.add_argument("--tested",type=Path);p.add_argument("--out",type=Path);p.add_argument("--prior-zip",type=Path)
    p.add_argument("--authorize-synthetic-writes",action="store_true");p.add_argument("--receipts",type=Path)
    x=p.parse_args()
    print("A19: verifying A16-A18 checkpoint provenance.",flush=True)
    chain=check_chain()
    if x.action=="checkpoints":
        print(json.dumps({"checkpoints":chain,"scope":"historical engineering and safeguard verification only","releaseEligible":False},indent=2));return 0
    need(x.tested is not None and x.out is not None,"Exact source and private output required")
    root=x.tested.resolve();out=x.out.resolve()
    a18.p17.check_checkout(root)
    need(not os.environ.get("FIRESTORE_EMULATOR_HOST") and not os.environ.get("FIREBASE_AUTH_EMULATOR_HOST"),"Live provider check cannot use emulator")
    if x.action=="prepare":
        need(x.prior_zip is not None,"Pinned prior ZIP required")
        return invoke("prepare",root,out,["--prior-zip",str(x.prior_zip.resolve())])
    if x.action=="status":return invoke("status",root,out)
    if x.action=="owner-dossier":
        need(x.receipts is not None,"Independent review receipts required")
        return invoke("owner-dossier",root,out,["--receipts",str(x.receipts.resolve())])
    need(x.authorize_synthetic_writes,"Separate explicit authorization required for synthetic tests")
    op,m,offline,audit=a18.verify_prepared(root,out,root/"proposed-f/multi-coach-review/implementation")
    fresh_rules(root,out,m["candidateRulesSHA256"])
    # Never resume ambiguous writes: existing exact gate evidence is revalidated.
    for gate in ("sync","media"):
        review=out/"review"
        if (review/("attempt-"+gate+".json")).exists():
            evidence=review/op.FILES[gate]
            need(evidence.is_file(),"Unresolved previous synthetic write; reconcile before retry")
            op.validate_gate(gate,evidence,m)
    env=local_env(CF+MEDIA)
    data=collect(json.loads((out/"firebase-public-config.json").read_text()))
    payload=json.dumps(data).encode()
    need(len(payload)<=60000,"Local credential payload too large")
    del data
    return invoke("verify-all",root,out,["--authorize-synthetic-writes"],env,payload)
if __name__=="__main__":
    try:sys.exit(main())
    except KeyboardInterrupt:
        print("Interrupted. Private evidence and write journals retained. Never blindly retry an unresolved write.",file=sys.stderr);sys.exit(130)
    except (ValueError,OSError,KeyError,subprocess.SubprocessError,getpass.GetPassWarning) as e:
        print("BLOCKED: "+type(e).__name__+". Review local stage and retained evidence. No deployment or rules activation.",file=sys.stderr);sys.exit(1)
