# BF16 Stability, Gradient Clipping & Activation Checkpointing

## Eliminating NaN Loss Spikes & VRAM OOMs
- On Ampere/Hopper GPUs (A100/H100), prefer `bf16.enabled: true` over `fp16` to avoid dynamic loss-scaler underflow and sudden NaN divergence on large Transformer training runs.
- Keep `gradient_clipping: 1.0` enabled and turn on `activation_checkpointing` (`partition_activations: true` when under tight VRAM) before resorting to CPU/NVMe `offload_optimizer`, which bottlenecks PCIe bandwidth.\n