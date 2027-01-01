# MinIO Distributed S3 Erasure Coding, Bucket Replication & Bitrot Healing Pack

Original Apache-2.0 engineering runbook covering MinIO erasure sets, active-active bucket replication, KMS SSE-KMS encryption, and mc admin heal drills.

## Included Skills
- `erasure-sets-and-bitrot-healing` - Erasure Set Parity Sizing & Automated Bitrot Healing
- `bucket-versioning-replication-and-ilm` - Active-Active Replication, Object Lock & ILM Tiering

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: f071b39e9721dedbad9b669dd3680eadbdb2f96d1a7a049ed37b6b961ef02ba0`)
- Verified `stateRoot`: `sha256-03e973dc1a48ad980c0574da3ae7e7d8c1936d952439efa3b3b0e38b92caa5cc`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/minio-s3-erasure-coding-ilm-replication-pack/build.mjs
node examples/minio-s3-erasure-coding-ilm-replication-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
