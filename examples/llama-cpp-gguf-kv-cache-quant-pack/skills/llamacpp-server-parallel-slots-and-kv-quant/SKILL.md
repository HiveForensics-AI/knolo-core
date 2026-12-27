---
name: llamacpp-server-parallel-slots-and-kv-quant
description: Multiply concurrent throughput in llama-server while bounding memory by sizing -c across --parallel slots, enabling -fa, and quantizing KV caches.
---
# llama-server Concurrency & KV-Cache Tuning

## Serving Optimization
- Remember `--ctx-size (-c)` in `llama-server` is divided across `--parallel (-np)` concurrent slots (`per_slot_ctx = ctx_size / parallel`): size `-c` to `desired_slot_context * parallel` (e.g. `-np 4 -c 32768` for 8k per slot) so concurrent requests do not truncate silently.
- Enable Flash Attention (`-fa`) together with KV-cache quantization (`-ctk q8_0 -ctv q8_0`) to slash long-context KV VRAM nearly in half with negligible quality degradation, and enable `--cont-batching` + prompt caching (`--cache-reuse`) for shared system prompts.
- Match CPU thread count (`-t`) to physical performance cores (never hyperthreads or efficiency cores) for optimal CPU prompt-eval speed.
