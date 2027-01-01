# VictoriaMetrics Cluster & Single-Node, vmagent Relabeling, vmauth Multi-Tenancy & Backups Pack

Original Apache-2.0 engineering runbook covering VictoriaMetrics vmstorage/vminsert/vmselect sizing, vmagent persistent queues, vmbackup incremental S3 snapshots, and MetricsQL.

## Included Skills
- `vmagent-persistent-queues-and-relabeling` - vmagent Disk-Backed Remote-Write Queues & Stream Aggr
- `cluster-sizing-and-vmauth-isolation` - vmstorage/vminsert/vmselect Sizing & vmauth RBAC
- `vmbackup-incremental-s3-and-downsampling` - vmbackup Incremental S3 Backups & Retention Filters

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 768542d330cc4d86993a79c27a34f3ebb88e61d611df558da3c9bd30ff4c528a`)
- Verified `stateRoot`: `sha256-e9d2190c8e73d9a5573192de1520876633170ac5d20953f37478b50f6afcbdf4`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/victoriametrics-cluster-vmagent-vmauth-ops-pack/build.mjs
node examples/victoriametrics-cluster-vmagent-vmauth-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
