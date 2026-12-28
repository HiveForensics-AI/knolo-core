# Google Cloud Dataproc Ephemeral Jobs, Enhanced Flexibility Mode (EFM) & Spot Workers Knowledge Pack

Cost-efficient GCP Spark/Hadoop engineering for Dataproc ephemeral per-job clusters, Enhanced Flexibility Mode Spot workers, GCS connector tuning, and Dataproc Serverless.

## Included Skills
- `dataproc-ephemeral-clusters-and-serverless` - Ephemeral Per-Job Clusters Over Long-Lived Clusters & Dataproc Serverless Batches
- `dataproc-efm-spot-workers-and-autoscaling` - Enhanced Flexibility Mode (EFM), Spot Secondary Workers & Graceful Decommission
- `dataproc-gcs-connector-and-iam-security` - Private IP + Personal Auth / Scoped Service Accounts & Persistent History Server

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 0be5c445e210a823fa2fbe52eac5a2e08cf79da1d58b1c8666586d965aefd809`)
- Verified `stateRoot`: `sha256-20b80c900ec1ce6fd43cbd1d4dc45f061e1a69251f4dcb980355e911cc768386`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/gcp-dataproc-ephemeral-preemptible-pack/build.mjs
node examples/gcp-dataproc-ephemeral-preemptible-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
