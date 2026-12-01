# Phase 5.5 — production launch gate
This is a local, offline launch decision helper, not a deployment. The prior combined workflow (46749994056) passed synthetic and emulator checks; it did not verify live infrastructure. A new candidate commit requires its own green workflow and fresh evidence.

Run from proposed-f on a trusted operator machine. Replace COMMIT with the exact 40-character reviewed candidate SHA. Choose a path outside the Git checkout for the private evidence file.

```sh
node release-preflight/phase5-launch-check.mjs template COMMIT > /private/path/icare-launch-evidence.json
node release-preflight/phase5-launch-check.mjs check COMMIT /private/path/icare-launch-evidence.json
```

The template starts with every check false and every timestamp null. Only independently confirmed checks may be marked true; record the actual verification UTC timestamp for each section. Do not commit evidence or put credentials, records or media into it. CI must never attest live checks. Exit 2 means blocked; exit 1 means invalid input; exit 0 for the check means all local attestations meet the existing classifier, not that evidence is independently validated or launch authorized. No network calls, provider writes, rules changes, design changes, or production promotion occur.

Remaining work: finish native coach parity, verify the actual deployed Firebase isolation and scoped sync, client media authorization and consent, separate media backup coverage, and confirm current Cloudflare rollback. Review the authenticated candidate using synthetic accounts only. Preserve existing verified backup where still applicable. See PHASE5-LIVE-REVIEW.md and RELEASE-CHECKPOINT.md. Do not merge or deploy until these are verified and owner approval applies to the exact candidate and rollout. After deployment verify sign-in, permissions, cross-device sync and both themes; roll back application code if needed without restoring or overwriting live data.
