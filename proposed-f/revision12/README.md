# V4 Proposed F — Revision 12 approved design checkpoint

The owner approved starting V4 on 2026-11-29. This commits the exact locally rebuilt, fictional-data comparison preview based on Revision 12, including the banner artwork/layout swap between roles while retaining the role-specific copy, actions and progress. Existing original CRM files under public/ and functions/ are unchanged. No production database, configuration, billing, or hosting has been modified.

## Build
Restore the six original fixtures using the existing proposed-f/restore-fixtures.py with the exact Revision 11 reference, then run:
    python proposed-f/revision12/build.py
Open proposed-f/revision12/dist/comparison.html. The SHA-256 manifest verifies the locked templates, fixture hashes and final HTML. Local Playwright checks passed both roles in light/dark at 1440, 768 and 390px for visible hero, assigned artwork and no hero overflow. No live authentication or full module functionality tested. Do not enter real client data.

## Integration stages
1. Use these locked presentation templates as the source of truth. Maintain a visual regression baseline and retain role-specific module routes.
2. Inventory existing production modules and map their interfaces to the design. Resolve the preview's shared Notes & Resources / Messages route and missing full program management separately; no fabricated functionality.
3. Integrate existing V4 local/emulator foundation using synthetic data only. Implement and test verified role identity, per-client authorization, onboarding, workouts, check-ins, calendars, notes, progress, messaging, exports, Academy, and resource permissions.
4. Audit real Firebase, Cloudinary, and Cloudflare isolation, rules, backup and recovery. No confidential media or production sync until independently verified. Preserve free-tier budget, manual provisioning and original CRM.
5. Require regression, authorization and isolated deployment checks before final release, migration or production switch. Do not make this mock the live CRM.

This is a build-start checkpoint, not a deployable connected CRM.
