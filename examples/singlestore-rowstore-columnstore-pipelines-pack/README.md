# SingleStore Universal Storage, Shard Keys & Exactly-Once Pipelines Knowledge Pack

Original Apache-2.0 engineering runbook covering SingleStore shard-key co-location, Universal Storage columnstore sort keys, Kafka/S3 exactly-once pipelines, and plan cache hygiene.

## Included Skills
- `shard-key-colocation-and-sort-keys` - SingleStore Shard Key Co-Location & Columnstore Sort Keys
- `exactly-once-kafka-s3-pipelines` - Exactly-Once Kafka/S3 Pipelines, Batch Sizing & Stored Proc Transforms
- `plancache-and-memory-governance` - Parameterized Queries, Plan Cache Hygiene & Resource Pools

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: a9866a9912baf401f825047c60367aac8918a11abdc7a966068c9d9c639c3d68`)
- Verified `stateRoot`: `sha256-2aa06e7a303634b38415ede40dda856fdda94ff035ad1016f18ba5d10f6f331b`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/singlestore-rowstore-columnstore-pipelines-pack/build.mjs
node examples/singlestore-rowstore-columnstore-pipelines-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
