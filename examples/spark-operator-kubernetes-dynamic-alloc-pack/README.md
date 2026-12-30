# Kubeflow Spark Operator on Kubernetes, Dynamic Executor Allocation & S3/Shuffle Storage Tuning Knowledge Pack

Original Apache-2.0 engineering runbook covering SparkApplication CRDs, PVC-backed shuffle storage, dynamic allocation with shuffle tracking, and History Server event logs.

## Included Skills
- `sparkapplication-dynamic-allocation-and-shuffle` - Kubernetes Dynamic Allocation & Shuffle-Tracking Guardrails
- `driver-executor-memory-overhead-and-spot` - PySpark MemoryOverhead Sizing & Spot-Safe Node Placement
- `event-logs-rbac-and-ttl-cleanup` - History Server Event Logs, Scoped RBAC & Pod Cleanup TTLs

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 840f0dc0dc83c0f519fc48d5029ef08e3fa19d7d2835b4589b42aa80c9a719fa`)
- Verified `stateRoot`: `sha256-1e8120a9e1031e4f8b32ec03b2d471c4f044dbf308635657ae8bdb1659efa679`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/spark-operator-kubernetes-dynamic-alloc-pack/build.mjs
node examples/spark-operator-kubernetes-dynamic-alloc-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
