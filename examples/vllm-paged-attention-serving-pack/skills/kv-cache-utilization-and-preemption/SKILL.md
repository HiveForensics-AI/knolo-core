# vLLM KV-Cache Memory Governance & Preemption Prevention

## Tuning GpuMemoryUtilization Safely
vLLM pre-allocates a fixed block pool for PagedAttention KV-cache after loading model weights and profiling peak activation memory.
- Set `--gpu-memory-utilization` (`GpuMemoryUtilization`) to `0.88`–`0.92` on dedicated inference nodes; leaving `0.08`–`0.12` headroom prevents CUDA OOM when CUDA graphs, NCCL communicators, or multimodal vision encoders allocate workspace buffers.
- Monitor `vllm:num_requests_waiting` and `vllm:num_preemptions_total`. Rising preemptions (swap/recompute) destroy p99 TTFT and TPOT; reduce `--max-num-seqs` or enable FP8 KV-cache (`--kv-cache-dtype fp8`) after calibrating scaling factors.
- Pin `--max-model-len` to the actual application context budget rather than the model's 128k ceiling so the scheduler reserves predictable KV blocks per sequence.

## Audit Checklist
1. Confirm `--swap-space` is bounded (4–8 GiB) so host RAM is never exhausted during traffic bursts.
2. Alert when KV-cache block utilization stays above 90% for more than 60 seconds.\n