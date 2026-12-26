# TensorRT-LLM Inflight Batching, FP8 Calibration & Engine Portability Pack

An original Apache-2.0 Knowledge Pack for GPU inference engineers building TensorRT-LLM engines, sizing paged KV-cache pools, calibrating FP8/AWQ quantization, and avoiding GPU-architecture mismatches.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `7125d7f5874b811559b8141413739997f10afe3cfaef6d8e546c760b91c23270` |
| State   | `sha256-cca45950e4763a6607ff2ed04d3f957c96497b61eee00b183a5539da25c309ef` |
| Bundle  | `sha256-0dbd9625cc1b3bdd09a9b0582943bafec2f55353235fd7abdcef0e5c5103d61f` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `engine-build-profiles-and-portability` | Practical rules & verification checklist |
| `inflight-batching-and-kv-cache-reuse` | Practical rules & verification checklist |
| `fp8-int4-awq-calibration-hygiene` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/tensorrt-llm-inflight-batching-pack/build.mjs
node examples/tensorrt-llm-inflight-batching-pack/verify.mjs
```
