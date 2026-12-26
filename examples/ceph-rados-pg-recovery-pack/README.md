# Ceph RADOS PG Sizing, OSD Recovery & Scrubbing Pack

An original Apache-2.0 Knowledge Pack for storage SRE agents tuning Ceph Placement Group ratios, OSD backfill throttling, nearfull ratio guardrails, and deep-scrub scheduling.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `cd4c378c54ca9cef50f1a1b4e777f7c38f6884398c74201906f51eb34078ac74` |
| State   | `sha256-9d150f9bb1c838dae91fd3db1a5b53f2bcb4a30a6e801ac8bcf6a1aa2ffde7ea` |
| Bundle  | `sha256-06cc5d887a15bc97432b42580260672c34dd225caaab85083f3af40a4208b841` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `osd-recovery-and-backfill-throttling` | Practical rules & verification checklist |
| `pg-autoscaler-and-full-ratio-guardrails` | Practical rules & verification checklist |
| `scrubbing-bluestore-and-mon-quorum` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/ceph-rados-pg-recovery-pack/build.mjs
node examples/ceph-rados-pg-recovery-pack/verify.mjs
```
