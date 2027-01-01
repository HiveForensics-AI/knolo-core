# Dask Distributed Python Compute, Worker Memory Spilling, Adaptive Scaling & Diagnostics Pack

Original Apache-2.0 engineering runbook covering Dask Scheduler/Worker memory thresholds, disk spill hygiene, serialization overhead, and TLS/dashboard security.

## Included Skills
- `worker-memory-thresholds-and-local-spill` - Worker Memory Targets, Spill-to-NVMe & Pause Limits
- `graph-chunking-and-scatter-hygiene` - Optimal Chunk Sizing & client.scatter Best Practices
- `tls-clusters-and-dashboard-isolation` - mTLS Cluster Security & Dashboard Reverse Proxy

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: d5d224c51fd68a2f2bc3df290532967b9f2c70cc14d3e194e8922a8ca8280e2f`)
- Verified `stateRoot`: `sha256-760a5c2e7b2684cea62c4d1b97b69bfcbfdd94165e08de72991fbcbd93620bbc`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/dask-distributed-scheduler-worker-spill-ops-pack/build.mjs
node examples/dask-distributed-scheduler-worker-spill-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
