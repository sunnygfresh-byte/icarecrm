"""Local A21 browser acceptance repair; exact application unchanged, no writes.
WebKit first. Only recognized interrupted listener errors during document reload
may be reconciled, and only after independent evidence of successful recovery.
"""
import ast
import hashlib
import pathlib
import re
import subprocess
import sys
import tempfile
import textwrap
import urllib.parse

SOURCE = "f8de6bb28a7316511f5a9e8931bced81df55a7e9"

HELPERS = r'''
def known_listener_error(*details):
    # WebKit can truncate the leading URL and can include whitespace inside
    # the query string. Match the exact host/path and terminal error text.
    # Do not print any part of the query or exception.
    path = r"(?<![A-Za-z0-9_.-])firestore\.googleapis\.com/google\.firestore\.v1\.Firestore/Listen/channel(?=\?|\s)"
    for detail in details:
        for line in str(detail or "").splitlines():
            line = line.strip()
            if (re.search(path, line)
                    and line.rstrip(".").endswith(" due to access control checks")):
                return True
    return False

def reload_listener_error(engine, phase, *details):
    return (engine == "webkit" and phase == "reload"
            and known_listener_error(*details))
'''

HOOK = r'''
trace = {"phase":"steady","generation":0,"oldFailures":0,
         "newFailures":0,"responses":0,"navigationErrors":0}
requests = {}

def listener(url):
    u = urllib.parse.urlsplit(url)
    return (u.scheme == "https" and u.hostname == "firestore.googleapis.com"
            and u.path == "/google.firestore.v1.Firestore/Listen/channel")

def request_started(r):
    if listener(r.url):
        requests[r] = trace["generation"]

def response_received(r):
    if (listener(r.url) and trace["phase"] == "new"
            and requests.get(r.request) == trace["generation"]
            and r.status == 200):
        trace["responses"] += 1

def request_failed(r):
    if not listener(r.url):
        return
    generation = requests.get(r)
    if trace["phase"] == "reload" and generation == trace["generation"]:
        trace["oldFailures"] += 1
    elif trace["phase"] == "new":
        if generation == trace["generation"] or generation is None:
            trace["newFailures"] += 1
        else:
            trace["oldFailures"] += 1

def navigated(frame):
    if frame == page.main_frame and trace["phase"] == "reload":
        trace["generation"] += 1
        trace["phase"] = "new"

def report_error(e):
    # Playwright's message and stack representations can differ.
    details = (getattr(e,"message",""),str(e),getattr(e,"stack",""))
    known = known_listener_error(*details)
    if reload_listener_error(engine,trace["phase"],*details):
        trace["navigationErrors"] += 1
        print("Pending reload interruption:",trace["navigationErrors"],flush=True)
    else:
        errors.append(type(e).__name__)
        print("FATAL page error: phase="+trace["phase"]+
              " listener_signature="+str(known),flush=True)

def verify_fresh_data():
    page.wait_for_function(
        """a=>{
          try {
            const own=window.__icareOwnProfile?.();
            const rows=a.role==='coach'
              ? JSON.parse(document.querySelector('#rows').textContent)
              : own?.rows;
            return !!rows && rows.profile?.some(
              p=>p.clientId===a.cid && /^Synthetic\b/i.test(p.displayName||'')
            ) && ['programs','workouts','calendar'].every(
              k=>Array.isArray(rows[k]) && rows[k].some(
                r=>typeof r.id==='string' && r.id.startsWith('synthetic-r12-')
              )
            );
          } catch {return false;}
        }""",
        arg={"role":role,"cid":cid},timeout=30000
    )

page.on("request",request_started)
page.on("response",response_received)
page.on("requestfailed",request_failed)
page.on("framenavigated",navigated)
page.on("pageerror",report_error)
'''

BEFORE = '''
verify_fresh_data()
need(not errors)
trace.update({"phase":"reload","oldFailures":0,"newFailures":0,
              "responses":0,"navigationErrors":0})
shell=reload_verified_portal(page,role,cid)
'''

AFTER = '''
verify_fresh_data()
page.wait_for_timeout(5000)
print("RELOAD RECOVERY:",engine,role,width,json.dumps(trace),flush=True)
checks = {
    "newDocument":trace["phase"]=="new",
    "newServerResponse":trace["responses"]>0,
    "noNewListenerFailures":trace["newFailures"]==0,
    "noUnexpectedPageErrors":not errors,
    "oldInterruptionCorroborated":(
        trace["navigationErrors"]==0 or trace["oldFailures"]>0
    )
}
print("RELOAD CHECKS:",json.dumps(checks),flush=True)
need(all(checks.values()))
recovery_records.append({
    "engine":engine,"role":role,"width":width,
    "freshData":"PASS","successfulResponses":trace["responses"],
    "oldListenerInterruptions":trace["oldFailures"],
    "navigationErrors":trace["navigationErrors"],
    "newListenerFailures":trace["newFailures"]
})
trace["phase"]="steady"
print("PASS: Authenticated reload and fresh synthetic records",flush=True)
reloads+=1
'''

def need(ok, message):
    if not ok:
        raise ValueError(message)

def repair(code):
    def replace(old,new):
        nonlocal code
        need(code.count(old)==1,"Unexpected verifier source")
        code=code.replace(old,new)
    replace("def main():",HELPERS+"\ndef main():")
    replace('for engine in ("chromium","webkit"):','for engine in ("webkit","chromium"):')
    replace("count=0;reloads=0;signouts=0","count=0;reloads=0;signouts=0;recovery_records=[]")
    replace('                    page.on("pageerror",lambda e:errors.append(type(e).__name__))',
            textwrap.indent(HOOK.strip()," "*20))
    replace("                                shell=reload_verified_portal(page,role,cid)",
            textwrap.indent(BEFORE.strip()," "*32))
    replace("                                need(not errors)\n                                reloads+=1",
            textwrap.indent(AFTER.strip()," "*32))
    replace("                        check_signed_out(page,role)",
            "                        verify_fresh_data()\n                        check_signed_out(page,role)")
    replace('    fd=os.open(folder/"live-browser-evidence.json"',
            '    need(len(recovery_records)==8)\n'
            '    evidence["reloadRecovery"]=recovery_records\n'
            '    evidence["verifierRevision"]="A21-WebKit-recovery-v2"\n'
            '    fd=os.open(folder/"live-browser-evidence.json"')
    # The JS regular expression in the hook must survive the Python string.
    code=code.replace("/^Synthetic\\b/i","/^Synthetic\\\\b/i")
    compile(code,"repaired-browser-verifier","exec")
    return code

def offline_tests(code):
    tree=ast.parse(code)
    names={"known_listener_error","reload_listener_error","read_network"}
    nodes=[n for n in tree.body if isinstance(n,ast.FunctionDef) and n.name in names]
    need(len(nodes)==3,"Missing verifier guard functions")
    env={"re":re,"urllib":urllib,"PROJECT":"icare-beta-v4"}
    exec(compile(ast.Module(body=nodes,type_ignores=[]),"<guard-tests>","exec"),env)
    known=env["known_listener_error"]
    classify=env["reload_listener_error"]
    prefix="firestore.googleapis.com/google.firestore.v1.Firestore/Listen/channel"
    actual="Fetch API cannot load https://"+prefix+"?foo=some spaces due to access control checks."
    truncated="/"+prefix+"?[REDACTED] due to access control checks."
    need(known(actual) and known(truncated),"Observed WebKit error variants not recognized")
    need(known("Error",truncated,actual),"Message/stack variant not recognized")
    for msg in ("TypeError: unrelated",
                actual.replace("Listen/channel","Write/channel"),
                actual.replace("firestore.googleapis.com","evilfirestore.googleapis.com"),
                actual.replace("due to access control checks.","because of a different error.")):
        need(not known(msg),"Overbroad error classification")
    need(classify("webkit","reload",actual),"Expected navigation error rejected")
    need(not classify("webkit","new",actual),"New document errors must remain fatal")
    need(not classify("webkit","steady",actual),"Steady-state errors must remain fatal")
    need(not classify("chromium","reload",actual),"Chromium errors must remain fatal")
    allowed=env["read_network"]
    need(allowed("https://"+prefix,"POST"),"Read listener blocked")
    for url,method in (
        ("https://firestore.googleapis.com/google.firestore.v1.Firestore/Write/channel","POST"),
        ("https://firestore.googleapis.com/v1/projects/icare-beta-v4/databases/(default)/documents:commit","POST"),
        ("https://identitytoolkit.googleapis.com/v1/accounts:update","POST"),
        ("https://firestore.googleapis.com/v1/projects/other/databases/(default)/documents/x","GET"),
        ("https://example.org/","GET")):
        need(not allowed(url,method),"Write or foreign endpoint allowed")
    need("/^Synthetic\\\\b/i" in code,"JS word boundary not preserved")
    print("PASS: Exact observed WebKit error variants, negative cases, phase restrictions and read-only network guards.",flush=True)

def main():
    if len(sys.argv)!=5:
        raise SystemExit("Usage: repair.py browserRunner tested evidence operator")
    runner,root,evidence,operator=map(lambda v:pathlib.Path(v).resolve(),sys.argv[1:])
    impl=root/"proposed-f/multi-coach-review/implementation"
    source=impl/"r12_live_browser_operator.py"
    actual=subprocess.check_output(["git","rev-parse","HEAD"],cwd=root,text=True).strip()
    need(actual==SOURCE,"Unexpected application checkout")
    need(not subprocess.check_output(["git","status","--porcelain","--untracked-files=no"],cwd=root,text=True).strip(),"Tracked checkout changed")
    code=repair(source.read_text(encoding="utf-8"))
    offline_tests(code)
    script=runner.read_text(encoding="utf-8-sig")
    anchor='str(impl / "r12_live_browser_operator.py")'
    need(script.count(anchor)==1,"Unexpected local runner")
    script=script.replace(anchor,"sys.argv[4]")
    compile(script,"browser-runner","exec")
    print("PASS: Both generated programs compile. WebKit runs first. No candidate assets modified.",flush=True)
    with tempfile.NamedTemporaryFile(dir=impl,suffix=".py",prefix="a21_recovery_v2_",delete=False) as f:
        f.write(code.encode("utf-8"))
        patched=pathlib.Path(f.name)
    try:
        with tempfile.TemporaryDirectory(dir=evidence) as folder:
            local=pathlib.Path(folder)/"browser.py"
            local.write_text(script,encoding="utf-8")
            result=subprocess.run([sys.executable,str(local),str(root),str(evidence),str(operator),str(patched)])
            return result.returncode
    finally:
        patched.unlink(missing_ok=True)

if __name__=="__main__":
    try:
        sys.exit(main())
    except Exception as e:
        print("HOLD: Local verifier preparation failed ("+type(e).__name__+"). No deployment.",file=sys.stderr)
        sys.exit(1)
