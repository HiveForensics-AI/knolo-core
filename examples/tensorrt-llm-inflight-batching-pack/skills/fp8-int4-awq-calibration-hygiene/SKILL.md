# FP8 / INT4-AWQ Quantization & Accuracy Verification

## Protecting Output Quality During Quantization
- On Hopper/Ada GPUs (H100/H200/L40S), prefer **FP8 weights + activations + FP8 KV-cache** calibrated with 512+ domain-representative prompts rather than generic Wikipedia snippets alone.
- Keep sensitive norms, embeddings, and LM head in BF16/FP16, and gate every quantized engine in CI against a held-out evaluation suite (JSON schema compliance, math/code exact match, perplexity delta < 1%).\n