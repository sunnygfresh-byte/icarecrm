#!/usr/bin/env python3
"""Read only GitHub environment policy; no secrets, no provider changes."""
import json,subprocess,sys
from pathlib import Path
repo="sunnygfresh-byte/icarecrm"
def gh(p):return json.loads(subprocess.check_output(["gh","api","repos/"+repo+"/"+p],stderr=subprocess.DEVNULL))
out=Path(sys.argv[1]);out.mkdir(parents=True,exist_ok=False)
report={"scope":"read-only GitHub policy metadata","ownerPolicy":"BLOCKED","providerConfiguration":"NOT TESTED","deployment":"NOT EXECUTED","releaseEligible":False}
try:
    e=gh("environments/icare-beta-v4-multi");p=gh("environments/icare-beta-v4-multi/deployment-branch-policies")
    reviewers=[r for r in e.get("protection_rules",[]) if r.get("type")=="required_reviewers"]
    ok=e.get("can_admins_bypass") is False and e.get("deployment_branch_policy",{}).get("custom_branch_policies") is True and len(reviewers)==1 and reviewers[0].get("prevent_self_review") is False and len(reviewers[0].get("reviewers",[]))==1 and reviewers[0]["reviewers"][0].get("type")=="User" and reviewers[0]["reviewers"][0].get("reviewer",{}).get("login")=="sunnygfresh-byte" and p.get("total_count")==1 and [(x.get("name"),x.get("type")) for x in p.get("branch_policies",[])]==[("v4-multi-coach-beta-review","branch")]
    report["ownerPolicy"]="PASS" if ok else "MISMATCH; authorized operator must reconcile"
except Exception:
    report["ownerPolicy"]="BLOCKED: environment metadata not accessible to read-only runner"
(out/"a16-github-policy.HOLD.json").write_text(json.dumps(report,indent=2)+"\n")
print(report["ownerPolicy"])
if report["ownerPolicy"]!="PASS":sys.exit(1)
