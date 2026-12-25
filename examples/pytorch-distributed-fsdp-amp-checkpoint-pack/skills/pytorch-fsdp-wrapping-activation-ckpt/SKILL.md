---
name: pytorch-fsdp-wrapping-activation-ckpt
description: Wrapping transformer blocks cleanly with FsdpWrappingPolicy, selective activation checkpointing, and backward prefetch.
---

# PyTorch FsdpWrappingPolicy, Activation Checkpointing & Prefetching

## Memory & Scaling Efficiency
- Apply a transformer-block-level FsdpWrappingPolicy (rather than wrapping only the root module or every tiny Linear layer) so all-gather/reduce-scatter communication overlaps cleanly with compute and peak parameter memory stays bounded.
- Combine `use_reentrant=False` activation checkpointing with `BackwardPrefetch.BACKWARD_PRE` and verify every rank executes identical control-flow collectives to avoid NCCL deadlocks.
