# Choosing ZeRO Stage 1/2/3 & Avoiding ZeroStage3GatherOverhead

## Matching Sharding Stage to Cluster Interconnect
- Start at the lowest ZeRO stage that fits model + optimizer + activations in GPU VRAM: **ZeRO-1** (optimizer states) or **ZeRO-2** (optimizer + gradients) deliver near-DDP throughput; reserve **ZeRO-3** (parameter sharding) for models that cannot fit under ZeRO-2 because ZeRO-3 adds AllGather communication per layer (`ZeroStage3GatherOverhead`).
- Enable `overlap_comm: true`, `contiguous_gradients: true`, and tune `reduce_bucket_size` / `stage3_prefetch_bucket_size` (e.g. `5e8` on NVLink, smaller on PCIe) to hide collective latency behind backward compute.
- Always ensure `train_batch_size == train_micro_batch_size_per_gpu * gradient_accumulation_steps * world_size` explicitly in config validation.\n