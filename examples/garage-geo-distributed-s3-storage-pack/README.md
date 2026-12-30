# Garage Geo-Distributed S3 Storage, CRDT Metadata & Layout Rebalancing Knowledge Pack

Original Apache-2.0 engineering runbook covering Deuxfleurs Garage 3-zone replication, staged cluster layout mutations, Zstd block storage, and scoped bucket keys.

## Included Skills
- zone-aware-layout-and-staged-rebalancing - Zone-Aware Cluster Layouts & Staged Rebalancing
- metadata-ssd-separation-and-rpc-security - Metadata SSD Isolation & Encrypted Inter-Node RPC
- scoped-bucket-keys-and-lifecycle-cleanup - Per-Bucket Least-Privilege Keys, Quotas & Repair Hygiene

## Verification Artifacts
- Pinned V5 Knowledge Image: verification/skills.v5 (sha256: 48948d4cdb6839ce4ed94ce1e2fcfa6d1a07e1bf7b3d37fc2d00a40344d3e9aa)
- Verified stateRoot: sha256-4cfd6d032cca94526148f57f8ffcdb2d5fa7919a3dcb2870dae17a9fb16551cd
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under verification/.

## Reproducible Commands
node examples/garage-geo-distributed-s3-storage-pack/build.mjs
node examples/garage-geo-distributed-s3-storage-pack/verify.mjs

## License
Apache-2.0 (see LICENSE).
