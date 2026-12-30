---
name: revision-traffic-splitting-and-gc
description: Manage tagged Knative Revisions, progressive percentage rollouts, and revision garbage-collection retention limits.
---
# Tagged Revision Canaries & Safe Rollback Garbage Collection

## Operational Guidance
- Assign explicit `tag: candidate` URLs on new Knative Revisions at `percent: 0` first to run smoke probes against the isolated revision route before shifting production traffic (`10% -> 50% -> 100%`).
- Pin `retain-since-last-active-time` and `min-non-active-revisions` in `config-gc` so the last known-good revision stays warm for instant traffic rollback while stale revisions do not exhaust etcd object quotas.
