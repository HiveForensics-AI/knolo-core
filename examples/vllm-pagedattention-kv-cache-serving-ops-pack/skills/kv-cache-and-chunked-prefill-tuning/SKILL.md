---
name: kv-cache-and-chunked-prefill-tuning
description: Prevent CUDA OOM errors while keeping time-to-first-token low under concurrency.
---
# KV-Cache Memory Headroom & Chunked Prefill Scheduling

## Operational Guidance
- Set vLLM --gpu-memory-utilization between 0.85 and 0.92 with explicit --max-model-len and --max-num-seqs so KV-cache blocks stay bounded without starving NCCL buffers.
- Enable --enable-chunked-prefill and --enable-prefix-caching for shared system prompts to eliminate prefill head-of-line blocking during long-context requests.
