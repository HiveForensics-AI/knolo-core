# llama.cpp GGUF Quantization Tiers, KV-Cache Offloading & Parallel Slot Memory Sizing Knowledge Pack

Local and edge LLM serving standards for llama.cpp / llama-server GGUF quantization selection, VRAM/KV-cache math, flash attention, and grammar-constrained outputs.

## Included Skills
- `llamacpp-gguf-quant-tiers-and-vram-math` - GGUF Quantization Tiers (Q4_K_M / Q5_K_M / Q8_0), Layer Offloading & VRAM Headroom
- `llamacpp-server-parallel-slots-and-kv-quant` - llama-server --parallel Slots, Flash Attention (-fa) & Q8_0 KV-Cache Quantization
- `llamacpp-gbnf-grammars-and-server-security` - GBNF / JSON-Schema Constrained Decoding, Timeout Caps & Localhost Binding

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 1ed0abbcbe7133a2af62dc8c92c2595da350073b8f832b553da8191c8c4b0939`)
- Verified `stateRoot`: `sha256-6e4d6efdf0f23b62698f157502ce242f1523b4f1ee825dd780a17f41e4c3197b`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/llama-cpp-gguf-kv-cache-quant-pack/build.mjs
node examples/llama-cpp-gguf-kv-cache-quant-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
