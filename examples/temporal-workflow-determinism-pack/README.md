# Temporal Workflow Determinism & Versioning Pack

An original Apache-2.0 Knowledge Pack for coding and SRE agents auditing Temporal workflows, event-history replay safety, patching, and Continue-As-New boundaries.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `ada7835021cceb2b64946aa79f8efb177bd7802946dc1e2753692ffceacb02d2` |
| State   | `sha256-19ad157a009bb4ba02212ec459e111f20ec09edb4e843ff2666ba0fa561004d0` |
| Bundle  | `sha256-4f007e1fa6a2b9b3c62931e0c4a98e9ff824d53aabadd768ff730ec82d664a84` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `replay-determinism-and-side-effects` | Practical rules & verification checklist |
| `patching-and-worker-versioning` | Practical rules & verification checklist |
| `continue-as-new-and-history-limits` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/temporal-workflow-determinism-pack/build.mjs
node examples/temporal-workflow-determinism-pack/verify.mjs
```
