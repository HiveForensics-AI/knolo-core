# Feast Feature Store Point-in-Time Joins, Online Redis Materialization & Skew Prevention Knowledge Pack

MLOps feature engineering standards for Feast point-in-time historical retrieval without data leakage, incremental materialization, and training-serving skew checks.

## Included Skills
- `feast-point-in-time-joins-and-ttl` - Preventing Target Leakage with Point-in-Time Joins, event_timestamp & Feature TTLs
- `feast-materialization-and-online-redis` - Incremental materialize-incremental Jobs, Redis Cluster Sizing & Latency SLAs
- `feast-registry-gitops-and-skew-detection` - Shared Remote Registry (S3/SQL), CI feast apply & Online-Offline Skew Auditing

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 6ab23949d8d5ba71617f26aee14fe98385a7d15fc321353802cac1e5105dd799`)
- Verified `stateRoot`: `sha256-12340bbf1f829c143eb7f2447c32a1f65892563185f176ecfabffb13bdaf087a`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/feast-feature-store-point-in-time-pack/build.mjs
node examples/feast-feature-store-point-in-time-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
