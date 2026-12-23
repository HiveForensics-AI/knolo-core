# Karpenter NodePool Consolidation, Disruption Budgets & Spot Fallback Pack

An original Apache-2.0 Knowledge Pack for Kubernetes FinOps and SRE agents configuring Karpenter consolidation policies, disruption budgets, drift detection, and Spot-to-On-Demand fallback.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `1bae0bc02b632b73b17e0c9175cd5f8890c7f3db157d2c83a96b19a66c9874ef` |
| State   | `sha256-2c2ac5bfe2413f92281f00dba642e4eefcd507b9975474b0e7d41f1bc20eaaf8` |
| Bundle  | `sha256-49c1399cceaee89ba91112b2ff24973ce0de32e4a7c107c1a626a09433fde324` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `consolidation-and-disruption-budgets` | Practical rules & verification checklist |
| `spot-fallback-and-instance-diversity` | Practical rules & verification checklist |
| `node-limits-drift-and-topology-spread` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/karpenter-nodepool-disruption-pack/build.mjs
node examples/karpenter-nodepool-disruption-pack/verify.mjs
```
