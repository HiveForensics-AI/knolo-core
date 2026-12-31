# Grafana Pyroscope Continuous Profiling, eBPF Ingestion, FlameQL & Object Storage Compaction Knowledge Pack

Original Apache-2.0 engineering runbook covering Grafana Pyroscope Alloy eBPF/SDK profiling, PhlareDB block compaction, Exemplar trace-to-profile correlation, and tenant retention limits.

## Included Skills
- `ebpf-and-sdk-continuous-profiling-intake` - Low-Overhead eBPF & SDK Continuous Profiling Ingestion
- `trace-to-profile-span-correlation` - Trace-to-Profile Span Correlation & Regression Diffs
- `object-storage-compaction-and-retention` - S3/GCS Compactor Hygiene & Tenant Retention Policies

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 0f992eb7eea85c60c1ad7d2790848fda9fa9aa39d6fba9ece47a148637563fc7`)
- Verified `stateRoot`: `sha256-3f7a86c5c21f9b0f93a8a98b4299387e5aaa6bde6459e10ca2b4af8d2b766089`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/grafana-pyroscope-continuous-profiling-ebpf-pack/build.mjs
node examples/grafana-pyroscope-continuous-profiling-ebpf-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
