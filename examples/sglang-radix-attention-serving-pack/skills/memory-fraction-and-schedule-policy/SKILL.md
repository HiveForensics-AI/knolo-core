# Tuning mem-fraction-static & Scheduling Conservativeness

## Preventing KV Eviction Thrashing
- Size `--mem-fraction-static` (typically `0.80`–`0.88`) to allocate the static KV-cache pool while preserving headroom for CUDA graph capture, activation tensors, and vision projectors.
- Tune `--schedule-conservativeness` (default `1.0`; raise slightly if observing frequent retractions under bursty long outputs) and choose `--schedule-policy lpm` (Longest Prefix Match) for prefix-heavy batch workloads vs `fcfs` for strict fairness.
- Keep `--chunked-prefill-size` aligned with GPU SM count (e.g. `4096`–`8192` on H100) to bound decode jitter during heavy prompt ingestion.\n