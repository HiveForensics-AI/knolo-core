---
name: ollama-parallel-vram-and-kv-quant
description: Prevent GPU OOMs and model-thrashing pauses in Ollama by sizing OLLAMA_NUM_PARALLEL, OLLAMA_MAX_LOADED_MODELS, and enabling OLLAMA_FLASH_ATTENTION.
---
# Concurrency & VRAM Memory Math

## Serving Performance
- Remember `OLLAMA_NUM_PARALLEL` multiplies KV-cache VRAM linearly (`kv_vram = per_slot_kv(num_ctx) * OLLAMA_NUM_PARALLEL`): enable `OLLAMA_FLASH_ATTENTION=1` and `OLLAMA_KV_CACHE_TYPE=q8_0` to halve KV memory and keep `OLLAMA_NUM_PARALLEL` sized realistically (`2–4`) for your GPU VRAM.
- Cap `OLLAMA_MAX_LOADED_MODELS` (e.g. `1` or `2` when pairing one LLM + one small embedding model like `bge-m3`) and tune `OLLAMA_KEEP_ALIVE` (`30m` or `-1` for dedicated GPU boxes) so Ollama never thrashes disk reloading 10 GB weights on every request.
- Verify GPU offload with `ollama ps` (`100% GPU` in the `PROCESSOR` column—partial CPU spillover slows generation dramatically).
