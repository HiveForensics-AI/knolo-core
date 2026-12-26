# Triton Dynamic Batching & MaxQueueDelayMicroseconds

## Balancing Throughput vs Tail Latency
Triton's dynamic batcher merges concurrent individual inference requests into GPU-efficient batches on the fly.
- Configure `max_batch_size` to the highest power-of-two batch that fits within GPU VRAM with safety margin for activation spikes.
- Set `preferred_batch_size: [4, 8, 16]` aligned with TensorRT optimization profiles so engines hit optimal CUDA kernel tiles.
- Tune `max_queue_delay_microseconds` (`MaxQueueDelayMicroseconds`) tightly (typically `1000` to `10000` µs = 1–10 ms): too small prevents batching under bursty traffic; too large directly adds fixed latency to p99 under low QPS.

## Queue Policies & Overload Protection
- Set `default_queue_policy { timeout_action: REJECT, default_timeout_microseconds: 200000, max_queue_size: 256 }` so overloaded replicas shed excess load cleanly with HTTP 503 / gRPC RESOURCE_EXHAUSTED instead of building multi-second queues.
