# NVIDIA Triton Dynamic Batching & Model Serving Pack

An original Apache-2.0 Knowledge Pack for inference-engineering agents configuring Triton Inference Server dynamic batchers, instance groups, warmup requests, and graceful overload shedding.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `63fcd30df9da684d7093acae687cc10c00c84d8a53cd77b17659dc1bb7f52c3a` |
| State   | `sha256-6b39a0d72018687d9342523523dd674febd5062d8d9aa10871e746d62365a380` |
| Bundle  | `sha256-1a257749d47e23a26bc41fcd063da4787077de1133020472d7484c505f632046` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `dynamic-batching-and-queue-delay` | Practical rules & verification checklist |
| `instance-groups-and-cuda-streams` | Practical rules & verification checklist |
| `ensembles-bls-and-shared-memory` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/triton-dynamic-batching-pack/build.mjs
node examples/triton-dynamic-batching-pack/verify.mjs
```
