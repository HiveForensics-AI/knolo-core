# Kyverno Kubernetes Policy Admission & Supply-Chain Safety Pack

An original Apache-2.0 Knowledge Pack for platform security agents authoring Kyverno ClusterPolicies, Cosign image signature verification, webhook failurePolicy isolation, and audit-to-enforce rollouts.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `e5fe6325a2501313a87297c8e9e81e8be4bb9bd5da9403d2b900f79181f8fa56` |
| State   | `sha256-4f312c9833bf483dd5e9b8da40a9444b807d2467f38117abaf044676e179bc71` |
| Bundle  | `sha256-fed3582b73318039c505d90f8930cecfdbb3b7046ad58755192f941feeab8241` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `webhook-failure-policy-and-namespace-isolation` | Practical rules & verification checklist |
| `cosign-image-signature-and-digest-pinning` | Practical rules & verification checklist |
| `mutation-idempotency-and-policy-testing` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/kyverno-kubernetes-policy-admission-pack/build.mjs
node examples/kyverno-kubernetes-policy-admission-pack/verify.mjs
```
