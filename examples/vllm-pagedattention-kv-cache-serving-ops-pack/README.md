# vLLM PagedAttention KV-Cache Sizing, Prefix Caching & Tensor Parallel Pack

Original Apache-2.0 engineering runbook covering vLLM gpu_memory_utilization, automatic prefix caching, chunked prefill, and multi-GPU NCCL stability.

## Included Skills
- `kv-cache-and-chunked-prefill-tuning` - KV-Cache Memory Headroom & Chunked Prefill Scheduling
- `tensor-parallel-nccl-health` - Tensor-Parallel Multi-GPU Placement & Health Probes

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 1683a17baa3b99fde8d68e16e4ee7fbe7577f3513ce4a0a2fc4fecadc8e2709b`)
- Verified `stateRoot`: `sha256-ecffb1c5f17a6b729cc54c88ee2320971914f657ff1b4a93a9c4ce4eeeb69de7`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/vllm-pagedattention-kv-cache-serving-ops-pack/build.mjs
node examples/vllm-pagedattention-kv-cache-serving-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
