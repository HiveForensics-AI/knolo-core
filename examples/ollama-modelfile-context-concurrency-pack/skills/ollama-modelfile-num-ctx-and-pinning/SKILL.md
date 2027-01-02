---
name: ollama-modelfile-num-ctx-and-pinning
description: Prevent silent prompt truncation and model drift in Ollama by creating explicit Modelfiles with PARAMETER num_ctx, temperature, and pinned model digests.
---
# Ollama Modelfile Configuration & Reproducibility

## Model Configuration
- Remember Ollama defaults `num_ctx` to `2048` or `4096` unless explicitly raised—for RAG, coding, or long JSON extraction, bake `PARAMETER num_ctx 16384` (or pass `options.num_ctx` per request) inside a version-controlled `modelfile` so system prompts and retrieved chunks are never silently truncated.
- Pin production models by exact tag + quantization (e.g. `qwen2.5:14b-instruct-q4_K_M`, never floating `:latest`) and record the `ollama show --modelfile` digest in deployment manifests.
- Keep `PARAMETER temperature 0`–`0.2` for structured extraction and tool-calling workloads.
