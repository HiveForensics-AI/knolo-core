# Universal Checkpoints & Elastic World-Size Recovery

## Surviving GPU Node Loss Without Losing Progress
- Convert or save DeepSpeed checkpoints in **Universal Checkpoint** format (`checkpoint.load_universal: true`) so training can resume cleanly on a different GPU count (`world_size` / DP / TP topology) after spot preemption or node hardware failure.
- Enable asynchronous checkpoint I/O (`aio` / `torch.distributed.checkpoint`) so multi-gigabyte optimizer dumps do not stall NCCL collectives past `TORCH_NCCL_HEARTBEAT_TIMEOUT_SEC`.\n