# Datadog Vector Observability Router, VRL Transforms, Disk Buffers & Sinks Pack

Original Apache-2.0 engineering runbook covering Vector VRL deterministic parsing, disk-backed adaptive buffers, end-to-end acknowledgements, and S3 Parquet archiving.

## Included Skills
- `vrl-parsing-and-disk-buffers` - VRL Safe Transforms & Disk-Backed Sink Buffers
- `adaptive-concurrency-and-s3-archiving` - Adaptive Request Concurrency & Low-Cost S3 Archiving

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 99ba06e5b7c3cb42fc2810fd7775d6ac1d08fdf11aae32ab2ee3a9d1cd77b22b`)
- Verified `stateRoot`: `sha256-b0c20c117568a59e6b01d6bbf3ea3704ee629d46f33ce9f54d76b4678f424da6`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/vector-dev-observability-pipeline-vrl-ops-pack/build.mjs
node examples/vector-dev-observability-pipeline-vrl-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
