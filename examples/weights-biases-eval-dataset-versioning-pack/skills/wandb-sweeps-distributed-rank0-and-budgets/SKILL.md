---
name: wandb-sweeps-distributed-rank0-and-budgets
description: Prevent W&B rate limits, duplicate runs, and runaway GPU bills by logging only on DDP rank 0 and capping Sweep run_cap with early_terminate.
---
# Distributed Training & Sweep Governance

## Cost & Scale Controls
- In PyTorch DDP / FSDP multi-GPU training, initialize `wandb.init()` strictly on **global rank 0** (passing `mode="disabled"` on non-zero ranks) so 64 GPUs do not spawn 64 duplicate runs or hammer W&B APIs.
- Always pair `wandb sweep` with explicit `run_cap` (`wandb agent --count 30`) and `early_terminate: { type: hyperband, min_iter: 3 }` so poorly performing hyperparameter trials stop early instead of burning GPU clusters overnight.
- Call `wandb.define_metric('val/loss', step_metric='global_step', summary='min')` so out-of-order async eval steps plot cleanly on a shared x-axis.
