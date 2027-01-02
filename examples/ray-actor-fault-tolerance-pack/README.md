# Ray Actor Fault Tolerance & Object Store Safety Pack

An original Apache-2.0 Knowledge Pack for distributed ML agents hardening Ray actor restarts, plasma object-store spilling, task idempotency, and placement-group scheduling.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `cce594c57e6f037e5c29840418b56db7470ded2eca1eb88ff6f0dcbde95f9efd` |
| State   | `sha256-43ac0a80f335da839500e7c29f85f992ca2561eb83d82bc72f1ec9b12afb57ac` |
| Bundle  | `sha256-a83d04c753f55828e1aa4839fc8b9b19824412df47719120731bd8a3c893296a` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `actor-restarts-and-task-retries` | Practical rules & verification checklist |
| `object-store-spilling-and-reference-leaks` | Practical rules & verification checklist |
| `placement-groups-and-oom-guardrails` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/ray-actor-fault-tolerance-pack/build.mjs
node examples/ray-actor-fault-tolerance-pack/verify.mjs
```
