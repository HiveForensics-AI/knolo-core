# InflightFusedBatching & Paged KV-Cache Tuning

## Maximizing GPU Utilization Under Mixed Prompt Lengths
- Always deploy with `gpt_attention_plugin` + `paged_kv_cache` + **Inflight Fused Batching** (`InflightFusedBatching`, `enable_chunked_context=true`) so incoming prefills and active decode tokens share every GPU iteration without waiting for the longest sequence in a batch to finish.
- Set `kv_cache_free_gpu_mem_fraction` (`0.85`–`0.90`) explicitly and enable `enable_kv_cache_reuse=true` for agentic/system-prompt workloads.
- Run offline benchmark sweeps (`trtllm-bench`) comparing TTFT and ITL across concurrency levels before promoting new engine builds.\n