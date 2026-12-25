---
name: pytorch-bf16-grad-clip-determinism
description: Keeping master weights/loss reductions in FP32, using FSDP clip_grad_norm_, and avoiding GradScaler overhead on BF16.
---

# PyTorch BF16 vs FP16 GradScaler, Distributed Grad Clipping & RNG Seeds

## Numerical Stability
- Prefer `torch.bfloat16` on Ampere/Hopper GPUs (wide exponent range eliminates FP16 underflow and removes `GradScaler` step-skipping), while keeping LayerNorm/RMSNorm, softmax/cross-entropy loss reductions, and optimizer master states in `float32`.
- Always call `model.clip_grad_norm_(max_norm)` (not raw `torch.nn.utils.clip_grad_norm_`) under FSDP so gradient norms are aggregated across shards correctly.
