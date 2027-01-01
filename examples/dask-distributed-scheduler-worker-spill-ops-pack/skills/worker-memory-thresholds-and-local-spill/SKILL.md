---
name: worker-memory-thresholds-and-local-spill
description: Prevent unmanaged Python memory fragmentation from OOM-killing Dask workers mid-graph.
---
# Worker Memory Targets, Spill-to-NVMe & Pause Limits

## Operational Guidance
- Set distributed.worker.memory.target (0.60), spill (0.70), pause (0.80), and terminate (0.95) with --local-directory mounted on fast local NVMe scratch rather than slow network storage.
- Match --nthreads and --nworkers to workload type (few threads per process for GIL-bound pure Python; multi-threaded processes for NumPy/Arrow/Pandas C-extensions).
