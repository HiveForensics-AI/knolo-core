# Grafana Pyroscope Continuous Profiling Ingestion, Block Compaction & Flamegraph Retention Knowledge Pack

Original Apache-2.0 engineering runbook covering Pyroscope eBPF and SDK profiling ingestion limits, S3 block compaction and retention policies, and query-frontend flamegraph caching.

## Included Skills
- `ebpf-sdk-profile-ingestion-limits` - Pyroscope Ingestion Rate Caps & Label Cardinality Guardrails
- `block-compaction-and-object-retention` - Object-Storage Block Compaction & Tenant Retention Policies
- `flamegraph-diff-query-caching` - Query-Frontend Splitting & Differential Flamegraph Triage

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 30207528c0bf638b27daeb5a053f646289aefb4cefb244b90f81aa4060270160`)
- Verified `stateRoot`: `sha256-4045426d2b7c1da11fbbc4acdd52562e332e63b8d57509286b21aca1c959171c`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/pyroscope-continuous-profiling-storage-pack/build.mjs
node examples/pyroscope-continuous-profiling-storage-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
