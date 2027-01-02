---
name: safetensors-sharding-mmap-and-dtype
description: Slash ML container startup RAM and load times by saving sharded SafeTensors checkpoints, using mmap, and setting explicit bf16/fp16 torch_dtype.
---
# Sharded Checkpoints & Memory-Efficient Loading

## Loading Performance
- Save large model weights in `2–5 GB` SafeTensors shards (`save_pretrained(..., max_shard_size="5GB", safe_serialization=True)`) with `model.safetensors.index.json` so distributed trainers and inference engines stream shards in parallel without doubling host RAM.
- Always pass explicit `torch_dtype=torch.bfloat16` (or `"auto"`) and `low_cpu_mem_usage=True` on `from_pretrained`—omitting `torch_dtype` silently upcasts weights to FP32 and doubles RAM/VRAM consumption.
- Leverage SafeTensors zero-copy `mmap` (`safe_open`) for fast cold starts and multi-process page sharing on Linux.
