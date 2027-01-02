---
name: llamacpp-gguf-quant-tiers-and-vram-math
description: Pick the right llama.cpp GGUF quantization and GPU layer count (-ngl) for accuracy vs speed without triggering CUDA/Metal OOM crashes.
---
# llama.cpp GGUF Quantization & VRAM Sizing

## Model Sizing Rules
- Default to `Q4_K_M` or `Q5_K_M` `gguf` quantizations (or imatrix `IQ4_XS` for tight VRAM) for general instruction models, stepping up to `Q6_K`/`Q8_0` for code-generation or strict JSON extraction where perplexity loss hurts reliability; avoid `< Q3` quants for tool-calling workloads.
- Budget total GPU VRAM as `model_weights_bytes + kv_cache_bytes + compute_scratch (~0.5–1.5 GB)` and verify exact GPU layer offloading (`-ngl 99` for full offload) via startup logs—even 1–2 unoffloaded layers spilling to system RAM can cut token/sec by 3–5x.
- Always verify downloaded `.gguf` SHA-256 digests and pin exact Hugging Face commit revisions in production manifests.
