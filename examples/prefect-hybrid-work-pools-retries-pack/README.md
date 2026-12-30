# Prefect Hybrid Work Pools, Task Concurrency Limits & Idempotent Flow Retries Knowledge Pack

Original Apache-2.0 engineering runbook covering Prefect worker/work-pool isolation, global concurrency limits, result persistence, and exponential-backoff retry design.

## Included Skills
- `work-pools-and-kubernetes-workers` - Prefect Work-Pool Segmentation & Kubernetes Job Templates
- `global-concurrency-and-rate-limits` - Global Concurrency Limits & Downstream API Throttling
- `result-persistence-and-cache-keys` - Idempotent Retries, Cache Keys & Remote Result Persistence

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 0e4433236b5c702c6eaffc80766b3f2611f50da1d09aee44fb2978059703f4d1`)
- Verified `stateRoot`: `sha256-8732c00442b0b12e8c06afe82622e9d3bfae26bd64ca33da83dddf3e04e8452b`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/prefect-hybrid-work-pools-retries-pack/build.mjs
node examples/prefect-hybrid-work-pools-retries-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
