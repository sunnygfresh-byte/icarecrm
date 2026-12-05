# A5 visual/data/motion checkpoint — HOLD
Base A4 72f509b54ff28b1f4b5ef4f1ececf413ea9cb51f. Locked reference unchanged. Client desktop typography and hero crop corrected using source values; original SVG icon paths and gauge geometry reused, demo fill removed. Existing photo source unchanged; independent asset identity for approved desktop and mobile remains unverified. Full icon and header parity not certified. Full route gallery with raw pixel differences requested; no visual approval until independently checked.
| Component | Existing source | Gap or change |
|---|---|---|
| Coach adherence | accounts, workouts, trainingLogs | pure contract only; explicit coach assignment, scheduled occurrence, due date/time, completion timestamp and full confirmed query missing |
| Strength | trainingLogs | pure comparable series contract; need exercise ID, timestamp, units and complete series |
| Client progress/overall milestones | profile, programs | pure milestone contract; verified milestone data absent |
| Pending clients | accounts.status | active-only roster; pending ownership and complete query missing |
| Needs attention | checkins, reviews, calendar | criteria, due date and status missing |
| Weekly sessions | calendar | complete coach-owned calendar query, session status/type missing |
| Plans completed | programs/workouts | distinct verified plan completion absent |
| Workouts/streaks | workouts/trainingLogs | scheduled occurrences and explicit completion missing; never treat assigned count as completion |
| Next session | calendar(date,time) | renderer selects earliest confirmed upcoming entry below 100-row cap; browser timezone pending reporting zone contract |
| Messages/tasks | messages/checkins | confirmed selected-client counts only; task state absent |
| Other modules | gallery | coverage requested, not certified |
Motion state foundation tested in CI, not wired to DOM or authenticated host; no video or claim of actual motion. No provider/rules/data writes or deployment. Owner approval on hold.