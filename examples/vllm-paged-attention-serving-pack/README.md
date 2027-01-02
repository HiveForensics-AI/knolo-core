# vLLM PagedAttention & KV-Cache Serving Pack

An original Apache-2.0 Knowledge Pack for inference engineers tuning vLLM KV-cache memory utilization, continuous batching chunked prefill, tensor parallelism, and preemption recovery.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `259adc3838e83fdabf699a405595a27d6c9906d7cb184d16807ca66e2fa3a4c8` |
| State   | `sha256-de66940c1d8f1a7eeb88061a799250fd2d3632d9ed46c59d470f04646bf79674` |
| Bundle  | `sha256-a6e3923b845d7791594366754a28c2db0c67a37ec221b422cf75286c9147f31f` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `kv-cache-utilization-and-preemption` | Practical rules & verification checklist |
| `chunked-prefill-and-prefix-caching` | Practical rules & verification checklist |
| `tensor-parallel-nccl-and-guided-decoding` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/vllm-paged-attention-serving-pack/build.mjs
node examples/vllm-paged-attention-serving-pack/verify.mjs
```
