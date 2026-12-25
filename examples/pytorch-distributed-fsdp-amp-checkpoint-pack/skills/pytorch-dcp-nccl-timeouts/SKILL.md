---
name: pytorch-dcp-nccl-timeouts
description: Writing reshardable async DCP checkpoints and configuring TORCH_NCCL_ASYNC_ERROR_HANDLING / Flight Recorder.
---

# PyTorch Distributed Checkpointing (DCP), Async Save & NCCL Watchdog

## Fault-Tolerant Training
- Use `torch.distributed.checkpoint` (DCP) with async staging so ranks write sharded state in parallel without gathering the whole model onto Rank 0 (avoiding host OOM and enabling resume on a different world size).
- Enable `TORCH_NCCL_ASYNC_ERROR_HANDLING=1` and NCCL Flight Recorder dump paths so stuck collectives terminate fast with exact rank/op diagnostics.
