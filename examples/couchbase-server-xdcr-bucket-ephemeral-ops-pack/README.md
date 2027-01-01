# Couchbase Server MDS Cluster Sizing, XDCR Replication, GSI Indexes, Ephemeral Buckets & Backup Pack

Original Apache-2.0 engineering runbook covering Couchbase Multi-Dimensional Scaling (MDS), Global Secondary Indexes (GSI), XDCR filtering, and cbbackupmgr incremental DR.

## Included Skills
- `mds-service-isolation-and-bucket-quotas` - Multi-Dimensional Scaling (MDS) & Bucket RAM Quotas
- `gsi-replica-indexes-and-n1ql-covering` - Covering GSI Indexes, Replicas & Query Plans
- `xdcr-filtering-and-cbbackupmgr-dr` - XDCR Cross-Region Sync & cbbackupmgr Incremental Backups

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 39c80cafe3b05fc4687f5189d9ab63fbb8b8eeb60951b45140d05bb52c934f24`)
- Verified `stateRoot`: `sha256-48eabbac3c6b227b4a7e52508825ac832a55345d0104a7996dcb6488a721e850`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/couchbase-server-xdcr-bucket-ephemeral-ops-pack/build.mjs
node examples/couchbase-server-xdcr-bucket-ephemeral-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
