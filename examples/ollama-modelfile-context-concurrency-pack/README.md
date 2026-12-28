# Ollama Modelfile num_ctx Memory Math, OLLAMA_NUM_PARALLEL & Safe Binding Knowledge Pack

Local and self-hosted LLM operations for Ollama Modelfile context sizing, VRAM concurrency math, Flash Attention / KV quantization, and localhost security boundaries.

## Included Skills
- `ollama-modelfile-num-ctx-and-pinning` - Explicit Modelfile num_ctx Sizing, Digest Pinning & Avoiding Silent 2048 Truncation
- `ollama-parallel-vram-and-kv-quant` - OLLAMA_NUM_PARALLEL / MAX_LOADED_MODELS Math, Flash Attention & q8_0 KV Cache
- `ollama-security-binding-and-timeouts` - Strict 127.0.0.1 OLLAMA_HOST Binding, Reverse-Proxy Auth & Streaming Timeouts

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: ef214a62147e309e942854faf30e7931112ad34e327059478db0d34c59d743fd`)
- Verified `stateRoot`: `sha256-796bc8a1462e6e86b1943486d90e5a4998cbfa3b55a42759417b28376baebbf1`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/ollama-modelfile-context-concurrency-pack/build.mjs
node examples/ollama-modelfile-context-concurrency-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
