#!/usr/bin/env python3
"""A16 local bridge: exact A15 checkout + existing protected operator.
Run locally only; never pass secrets as arguments or upload evidence with tokens.
"""
import argparse,importlib.util,subprocess,sys
from pathlib import Path
SOURCE="f8de6bb28a7316511f5a9e8931bced81df55a7e9"
BRANCH="v4-r12-proposal-f-visual-repair-a2"
RUN="47484735534"
def load(path,name):
    spec=importlib.util.spec_from_file_location(name,path);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
def main():
    p=argparse.ArgumentParser();p.add_argument("--tested",type=Path,required=True);p.add_argument("action",choices=["prepare","verify-all","status","owner-dossier"]);p.add_argument("args",nargs=argparse.REMAINDER);a=p.parse_args()
    root=a.tested.resolve()
    if subprocess.check_output(["git","rev-parse","HEAD"],cwd=root,text=True).strip()!=SOURCE:raise ValueError("Exact A15 source required")
    if subprocess.check_output(["git","status","--porcelain","--untracked-files=no"],cwd=root,text=True).strip():raise ValueError("Uncommitted tracked changes")
    impl=root/"proposed-f/multi-coach-review/implementation"
    if a.action=="owner-dossier":
        m=load(impl/"r12-owner-review-dossier.py","dossier");m.op.BRANCH=BRANCH
        sys.argv=[str(impl/"r12-owner-review-dossier.py"),"--run",RUN,*a.args];m.main()
    else:
        m=load(impl/"r12-operational-acceptance.py","op");m.BRANCH=BRANCH
        sys.argv=[str(impl/"r12-operational-acceptance.py"),a.action,"--run",RUN,*a.args];m.main()
if __name__=="__main__":
    try:main()
    except Exception as e:print("BLOCKED: "+type(e).__name__+". No automatic deployment.",file=sys.stderr);sys.exit(1)
