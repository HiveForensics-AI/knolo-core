# SeaweedFS Volume Replication, Erasure Coding Compaction & S3 Gateway Operations Knowledge Pack

Original Apache-2.0 engineering runbook covering SeaweedFS Raft masters, rack-aware volume replication, Reed-Solomon erasure coding, Filer metadata HA, and S3 IAM.

## Included Skills
- rack-aware-replication-and-raft-masters - SeaweedFS Raft Master Quorum & Placement Replication
- erasure-coding-and-vacuum-compaction - Cold-Volume Erasure Coding & Vacuum Compaction
- filer-ha-and-s3-iam-policies - Filer Metadata High Availability & Scoped S3 Gateway IAM

## Verification Artifacts
- Pinned V5 Knowledge Image: verification/skills.v5 (sha256: 3a3091ca0cc31c108f6016abffc904cbbb98c729aac2405e0c3797a45b786e61)
- Verified stateRoot: sha256-8cb99910d6ac2244c9b1d894ccf3d4f89d0e9d9eff324d1a7c64c31054236e62
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under verification/.

## Reproducible Commands
node examples/seaweedfs-erasure-coding-s3-gateway-pack/build.mjs
node examples/seaweedfs-erasure-coding-s3-gateway-pack/verify.mjs

## License
Apache-2.0 (see LICENSE).
