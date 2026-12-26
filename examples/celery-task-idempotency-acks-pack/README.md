# Celery Task Idempotency, Visibility Timeout & Broker Safety Pack

An original Apache-2.0 Knowledge Pack for Python backend agents hardening Celery acks_late delivery, Redis visibility_timeout duplicates, task time limits, and worker memory leak recycling.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `9e2667adda15b19a0f32b9f682058e38e8e3a5900e0d794f14d3c92e935d8cda` |
| State   | `sha256-7126f01ab7dc9e2cf8684c1d7d0df00890fe3929e651598440a233c47bfa8d89` |
| Bundle  | `sha256-dc180a2c8325a735fb05336e155560ec0139c4d37582e91026096de964cc72cd` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `acks-late-and-idempotency-keys` | Practical rules & verification checklist |
| `redis-visibility-timeout-and-prefetch` | Practical rules & verification checklist |
| `time-limits-retries-and-memory-recycling` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/celery-task-idempotency-acks-pack/build.mjs
node examples/celery-task-idempotency-acks-pack/verify.mjs
```
