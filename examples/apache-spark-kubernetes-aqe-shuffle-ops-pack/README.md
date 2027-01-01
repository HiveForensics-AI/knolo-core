# Apache Spark on Kubernetes AQE Skew Handling, Shuffle Storage & OOM Pack

Original Apache-2.0 engineering runbook covering Spark Adaptive Query Execution, NVMe local shuffle disks, executor memoryOverhead, and Dynamic Allocation.

## Included Skills
- `aqe-skew-join-and-shuffle-partitions` - Adaptive Query Execution & Skewed Shuffle Mitigation
- `executor-memory-overhead-and-spot-resilience` - Executor memoryOverhead Sizing & Spot Instance Decommissioning

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: fa1dacb706e04d52d273f6901a513572163d2376dda52400d933c245ba1641ee`)
- Verified `stateRoot`: `sha256-8d368d15a902875dde713885959a7f846427f15d66674916772c820e16f18729`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/apache-spark-kubernetes-aqe-shuffle-ops-pack/build.mjs
node examples/apache-spark-kubernetes-aqe-shuffle-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
