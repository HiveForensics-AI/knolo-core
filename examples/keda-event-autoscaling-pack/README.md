# KEDA ScaledObject Cooldowns, TriggerAuthentication & Scale-to-Zero Knowledge Pack

Kubernetes event-driven autoscaling rules for KEDA queue-lag triggers, workload-identity TriggerAuthentication, and thrash-free cooldown policies.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `3a8d8010894d25b9c4fe2359e49fa929a640a7a674504d01c39e375dc31b828c` |
| State   | `sha256-bc55b0e739d73fe60f3ebc1ae0db53c774fa3e6d52288dc09b5af4e92e43e72a` |
| Bundle  | `sha256-c6fdcea0a082a277cb2c1580a4e0655a0c0b6e92d3872c8d0ef69ee3d89fc462` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `keda-scaledobject-cooldown-stability` | Practical rules & verification checklist |
| `keda-trigger-authentication-security` | Practical rules & verification checklist |
| `keda-scale-to-zero-graceful-drain` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/keda-event-autoscaling-pack/build.mjs
node examples/keda-event-autoscaling-pack/verify.mjs
```
