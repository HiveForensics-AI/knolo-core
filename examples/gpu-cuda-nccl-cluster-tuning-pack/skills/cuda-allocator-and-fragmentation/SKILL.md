---
name: cuda-allocator-and-fragmentation
description: Curb PyTorch CUDA allocator fragmentation, host-to-device sync stalls, and dynamic shape recompilation.
---
# CUDA Caching Allocator Expandable Segments & OOM Prevention

## Memory & Stream Hygiene
- Set `PYTORCH_CUDA_ALLOC_CONF=expandable_segments:True` for variable sequence-length workloads to eliminate reserved-but-unallocated fragmentation OOMs.
- Avoid `.item()`, `.cpu()`, or `torch.cuda.synchronize()` inside inner training loops; unintentional stream synchronization drains the GPU command queue and exposes Python overhead.
