"""Read-only diagnostic of restored beta rules; never activates or writes Firestore data."""
import hashlib,json,os,sys,urllib.parse,urllib.error,urllib.request
from pathlib import Path
def expected_status(allowed,collection,status):
    return status in ((200,) if collection else (200,404)) if allowed else status==403
def main():
    if len(sys.argv)!=3:raise ValueError()
    batch=Path(sys.argv[1]).resolve();review=Path(sys.argv[2]).resolve()
    if batch not in review.parents or review.name!="review" or os.getenv("FIRESTORE_EMULATOR_HOST") or os.getenv("FIREBASE_AUTH_EMULATOR_HOST"):raise ValueError()
    path=batch.parent/"r12-authorized-live-batch.py";raw=path.read_bytes()
    if hashlib.sha1(b"blob "+str(len(raw)).encode()+b"\0"+raw).hexdigest()!="e5ab66641cd65ab546f067e06a73359ab2fa4bc6":raise ValueError()
    import importlib.util
    spec=importlib.util.spec_from_file_location("operator",path);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
    package=batch/"source/proposed-f";manifest=m.read(review/"release-review-manifest.json")
    m.valid_evidence(manifest,m.read(review/"scoped-rules-emulator-evidence.json"),m.read(review/"live-activation-prerequisites.HOLD.json"))
    old=m.verify_retry(review,manifest)
    adc=m.node_text(m.ADC,package).strip()
    def get(url):return m.request(url,token=adc)[1]
    active=get(m.RULEBASE+m.RELEASE)["rulesetName"]
    m.need(active==old,"Restored ruleset changed; no further tests")
    files=get(m.RULEBASE+old)["source"]["files"]
    m.need(len(files)==1 and m.sha(files[0]["content"].encode())==manifest["previousRulesSHA256"],"Recovery rules hash mismatch")
    m.need(get("https://cloudbilling.googleapis.com/v1/projects/"+m.PROJECT+"/billingInfo")["billingEnabled"] is False,"Billing no longer disabled")
    print("PASS: active previous rules and recovery checksum verified.",flush=True)
    marker=review/"authorized-ruleset-created.HOLD.json"
    if marker.exists():
        c=m.read(marker);r=get(m.RULEBASE+c["ruleset"])["source"]["files"]
        m.need(len(r)==1 and m.sha(r[0]["content"].encode())==m.RULES,"Created ruleset checksum mismatch")
        print("Latest retry: candidate creation recorded and verified; later activation step failed.",flush=True)
    else:print("Latest retry: no candidate-creation marker; failure occurred before that checkpoint was recorded.",flush=True)
    actors=json.loads(m.node_text(m.META,package,json.dumps(m.TENANTS)))
    cfg=m.read(batch/"inputs/public-config.json")
    m.need(cfg["projectId"]==m.PROJECT and cfg["authDomain"]==m.PROJECT+".firebaseapp.com","Wrong public config")
    first=m.decrypt_saved(batch.parent,"iphone-logins.dpapi")
    second=m.decrypt_saved(batch.parent,"r12-second-synthetic-passwords.dpapi")
    tokens={}
    for n in m.ROLES:
        a=actors[n]
        password=m.saved_password(first,a["email"],a["role"]) or m.saved_password(second,a["email"],a["role"],role_only=n.endswith("B"))
        m.need(password,"Saved synthetic password unavailable for "+n)
        _,v=m.request("https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key="+urllib.parse.quote(cfg["apiKey"],safe=""),"POST",data={"email":a["email"],"password":password,"returnSecureToken":True})
        m.need(v.get("localId")==a["uid"] and isinstance(v.get("idToken"),str),"Sign-in identity mismatch")
        tokens[n]=v["idToken"]
    print("PASS: four fresh synthetic sign-ins; registry confirmed empty.",flush=True)
    paths=[("profile/current",False),("contact/current",False),("programs",True),("workouts",True),("calendar",True),("trainingLogs",True),("messages",True),("checkins",True),("checkinReviews",True),("measurements",True),("nutritionLogs",True),("appointmentRequests",True),("sharedNotes",True)]
    failures=[];count=0
    def check(label,path,n,allowed,collection=False):
        nonlocal count
        headers={"Authorization":"Bearer "+tokens[n]} if n else {}
        q=urllib.request.Request(m.DB+"/"+path+("?pageSize=1" if collection else ""),headers=headers,method="GET")
        try:
            with urllib.request.build_opener(m.NoRedirect).open(q,timeout=15) as r:status=r.status
        except urllib.error.HTTPError as e:status=e.code;e.close()
        except (OSError,TimeoutError):status=0
        count+=1
        if not expected_status(allowed,collection,status):
            failures.append(label+" / "+(n or "anonymous")+" / expected "+("200" if collection else "200 or 404") if allowed else label+" / "+(n or "anonymous")+" / expected 403")
            failures[-1]+=" / actual "+(str(status) if status else "network error")
    for n in m.ROLES:
        a=actors[n];check("identity","icareV4Identities/"+a["uid"],n,True)
        if n.startswith("client"):
            prefix="icareV4Tenants/"+a["tenant"]+"/"
            for p in ("accounts/"+a["uid"],"clientAccountIndex/"+a["cid"],"clients/"+a["cid"]+"/permissions/current","clients/"+a["cid"]+"/communicationAccess/current"):check("own "+p.split("/")[0],prefix+p,n,True)
    for suffix,other in (("A","B"),("B","A")):
        a=actors["client"+suffix]
        prefix="icareV4Tenants/"+a["tenant"]+"/clients/"+a["cid"]+"/"
        for path,collection in paths:
            for n,allowed in (("coach"+suffix,True),("client"+suffix,True),("coach"+other,False),("client"+other,False),(None,False)):
                check("tenant "+suffix+" "+path,prefix+path,n,allowed,collection)
        for n,path in (("coach"+other,"icareV4Identities/"+a["uid"]),("client"+other,"icareV4Tenants/"+a["tenant"]+"/accounts/"+a["uid"]),(None,"icareV4Identities/"+a["uid"])):check("tenant "+suffix+" foreign identity/account",path,n,False)
        print("Restored baseline tenant "+suffix+" checks complete.",flush=True)
    m.need(get(m.RULEBASE+m.RELEASE)["rulesetName"]==old,"Rules changed during diagnostic")
    print("Baseline diagnostic: "+str(count)+" read checks; "+str(len(failures))+" mismatches.",flush=True)
    for f in failures:print("MISMATCH: "+f,flush=True)
    print("DIAGNOSTIC ONLY - HOLD. No rule activation, registry writes, sync writes, media writes or deployment.",flush=True)
if __name__=="__main__":
    try:main()
    except Exception as e:print("BLOCKED: read-only diagnostic ("+type(e).__name__+"). No Firebase rule or data changes.",file=sys.stderr);sys.exit(1)
