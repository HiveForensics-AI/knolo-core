---
name: tensor-parallel-nccl-health
description: Avoid silent GPU hangs and cold-start probe failures in Kubernetes.
---
# Tensor-Parallel Multi-GPU Placement & Health Probes

## Operational Guidance
- Bind vLLM tensor-parallel workers onto NVLink-connected GPUs within a single node and configure startupProbe timeouts long enough for safetensors weight loading.
- Export vLLM Prometheus metrics (vllm:num_requests_waiting, vllm:gpu_cache_usage_perc) to trigger horizontal autoscaling before queue latency spikes.
