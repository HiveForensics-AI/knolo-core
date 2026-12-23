# Instance Groups, GPU Concurrency & Warmup

## Right-Sizing Model Instances
- Running `count: 2` GPU instances per device can overlap H2D/D2H memory transfers with compute on small/medium models, but over-allocating instances on large LLMs or vision models causes VRAM OOM and SM thrashing.
- Always pin `kind: KIND_GPU` explicitly for GPU models and `KIND_CPU` for lightweight pre/post-processing Python backends in ensembles so CPU steps do not allocate CUDA contexts.

## Eliminating Cold-Start Latency Spikes
- Declare `model_warmup` entries in `config.pbtxt` covering both batch size 1 and `max_batch_size` with zero-filled or sample tensors so TensorRT/CUDA graphs and cuDNN autotuners finish before readiness probes (`/v2/health/ready`) return 200.
