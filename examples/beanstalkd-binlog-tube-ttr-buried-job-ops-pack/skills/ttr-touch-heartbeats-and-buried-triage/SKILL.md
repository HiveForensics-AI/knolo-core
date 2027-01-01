---
name: ttr-touch-heartbeats-and-buried-triage
description: Prevent duplicate job execution on long tasks and recover poisoned jobs cleanly.
---
# TTR Deadlines, Touch Heartbeats & Buried Job Inspection

## Operational Guidance
- Set realistic per-job TTR (time-to-run) values and have workers send touch commands before TTR expiry on legitimate long-running work, preventing automatic re-release to a second worker.
- Bury jobs after bounded release retries and alert on current-jobs-buried via stats-tube so operators can inspect, fix, and kick failed tasks.
