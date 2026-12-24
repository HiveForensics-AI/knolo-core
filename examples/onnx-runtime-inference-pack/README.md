# ONNX Runtime Execution Providers, INT8 Quantization & Session Threading Knowledge Pack

Deterministic ML serving practices for ONNX Runtime graph optimization caching, static INT8 quantization calibration, and intra/inter-op thread pool tuning.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `f66c161459814d158d401c4f5b5166c555a29e777328210471e02763b9ce3d01` |
| State   | `sha256-187a68caa2084b8917a1b13bbf7687aa7289180457ba1650902a28aeba624e86` |
| Bundle  | `sha256-1517af420c71e3b0ed5954cebcc6cbfbf4a6f496605fb6cc6e2b4f2d49546e66` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `onnx-execution-providers-cache` | Practical rules & verification checklist |
| `onnx-int8-quantization-calibration` | Practical rules & verification checklist |
| `onnx-session-threading-memory` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/onnx-runtime-inference-pack/build.mjs
node examples/onnx-runtime-inference-pack/verify.mjs
```
