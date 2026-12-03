# Revision 12 integration source

This branch retains the approved design reference, the integration source and selected regression tests. The current state is staged. The protected Pages workflow still pins the earlier approved beta archive.

The assembled design reference hashes to `c1ac059bc18d09c3b6b289356800b91320c7a07e403360def7b99d172bed4289`. It is a fictional preview used for visual baselines and source markup. The separately published beta preview uses a different design artifact and checksum. Keep those artifacts distinct.

Reconstruct the reference and all six fixtures with `node ../restore-r12-reference.mjs <new-directory>` from this implementation folder. Four exact fixture payloads come from the repository's existing packed preview. The two remaining fixtures come from integrity-checked archives in `revision12/fixture-archives`. The builder validates every fixture and the assembled reference. The offline preview scripts are input data. They are never installed as authenticated portal handlers.

Build from this folder with `node build-r12-integrated.mjs <verified-beta-release-zip> <beta-public-firebase-config-json> <exact-active-beta-rules-file> <new-output-directory>`. It requires Node 22, the repository's existing esbuild dependency, and Python. On Windows set `$env:ICARE_PYTHON` to the verified Python executable when it is not on PATH. Use `multi-coach-pages.zip` from GitHub prerelease `icare-beta-v4-multi-native-review`. The public Firebase config accepts exactly the beta `apiKey`, `appId`, `authDomain`, and `projectId` keys. Keep the active rules and all private configuration outside Git. The tool pins the input archive and rules, builds static Pages assets, and emits candidate Firestore rules separately. It has no provider write path.

Program, workout, and appointment updates target records created by the new editor. Optimistic revisions avoid stale overwrites. The existing rules and behavior for prior unmanaged records remain in force. Client-owned media uses separate Cloudinary names and consent records, with membership, account association, and permission checks before provider access.

The working hosted beta remains the rollback checkpoint. Outstanding release gates include full native module and design parity, live client-owned media verification against the candidate rules, and owner approval of the exact updated artifact. The current promotion marker and protected workflow are untouched.

