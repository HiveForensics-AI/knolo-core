---
name: adaptive-batching-and-latency-bounds
description: Configure BentoML @bentoml.api adaptive batching max_batch_size and max_latency_ms without blowing p99 SLOs.
---
# Adaptive Micro-Batching & p99 Latency Guardrails

## Operational Guidance
- Set explicit max_batch_size and max_latency_ms (for example 20-50ms) on GPU inference endpoints so BentoML coalesces concurrent requests under high QPS while capping single-request wait time during low traffic.
- Separate CPU-bound tokenization or image preprocessing into lightweight API workers while pinning GPU model weights inside dedicated GPU service workers so tokenization never stalls CUDA streams.
