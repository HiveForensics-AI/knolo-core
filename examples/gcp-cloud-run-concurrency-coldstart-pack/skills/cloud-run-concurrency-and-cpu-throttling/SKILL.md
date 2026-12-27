---
name: cloud-run-concurrency-and-cpu-throttling
description: Eliminate Google Cloud Run background-task stalls and cold-start latency spikes by tuning concurrency, startup CPU boost, and CPU billing mode.
---
# Cloud Run Concurrency & CPU Allocation

## Runtime Configuration
- Remember `cloud-run` **throttles CPU to near zero** between HTTP requests under default request-based billing—never spawn fire-and-forget background goroutines/promises after returning an HTTP response unless you enable `--no-cpu-throttling` (instance-based billing) or offload to Cloud Tasks/PubSub.
- Match `--concurrency` to runtime behavior: `80–250` for async I/O (Go, Node, Rust), `1–4` for single-threaded Python/CPU-heavy inference containers to avoid queueing tail latency.
- Enable `--cpu-boost` (Startup CPU Boost) and set `--min-instances=1` (or `2` for multi-zone HA) on latency-sensitive production APIs to eliminate cold starts.
