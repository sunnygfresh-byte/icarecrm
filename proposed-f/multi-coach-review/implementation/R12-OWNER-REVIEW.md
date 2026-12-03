# Owner review and release package handoff — HOLD

The combined offline workflow passed at commit 36b352799dd723cfab640b74260bd31f29543a09 (run 47189838800). It used synthetic emulator rules and mocked media; it did not retain a release artifact. Do not deploy it.

## Build the review package
In the existing authorized local operator workspace, integrate the reviewed changes on an isolated working branch and preserve any newer Codex work. Use Python 3 and Node 22 with the existing dependencies installed.

Run from the repository root:

```text
python proposed-f/multi-coach-review/implementation/prepare-r12-review-package.py --prior-zip "<existing reviewed multi-coach-pages.zip>" --public-config "<existing public beta Firebase config JSON>" --active-rules "<exact active beta rules snapshot>" --out "<new private directory outside Git>"
```

Do not send credentials or rules containing private identifiers in chat or commit them. The script rejects incorrect pinned inputs and dirty tracked source and writes deterministic Pages ZIP, individual file hashes, candidate and previous rules separately and HOLD manifest. It does not publish or approve.

## Required before actual owner approval
- Complete missing native dashboard/profile/resources/admin functionality and verify all affected routes.
- Run authenticated client PNG and PDF uploads, digest-matched retrieval by authorized actors, consent withdrawal and cross-tenant/anonymous denial using synthetic accounts in the authorized candidate environment.
- Test the exact source and package with the active-rule snapshot and proposed rules, compare the rule diff and preserve rollback data; obtain any required authorization for candidate environment and rules updates.
- Run connected visual parity and regression tests. Record redacted evidence against exact source and archive SHA. Review secrets and private data before publication. The package script is not a secret scanner.
- Only after all gates pass, produce the final reviewed archive and update the existing protected promotion workflow's release tag, SHA pins and marker consistently. Preserve owner-only review, branch restriction and rollback. Coordinate rules deployment and rollback with the Pages candidate. Do not use the old workflow dispatch as a shortcut.
- Queue the exact final artifact on the designated beta review branch. In GitHub Actions open the new run, review the source and release SHA, and use Review deployments / Approve and deploy only for that exact verified candidate. No approval is pending as of creation of this handoff.
- Post-deploy verify authenticated functionality and media; revert candidate Pages and any associated rules safely if critical verification fails.

Existing promotion workflow pins the old artifact 2fafb6367ff9eebca54ab43a2c064498dbae1c7d3657be7cc239f46878901707. Do not change it yet.
