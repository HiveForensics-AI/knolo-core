# Incus System Containers, OCI Application Workloads & Cluster Storage Migration Knowledge Pack

Original Apache-2.0 engineering runbook covering Incus 3-node Dqlite clustering, ZFS/Ceph storage pools, OVN microcloud networking, and live container/VM evacuations.

## Included Skills
- `dqlite-cluster-quorum-and-evacuation` - Incus Dqlite Cluster Quorum & Zero-Downtime Host Evacuation
- `zfs-ceph-storage-pools-and-snapshots` - ZFS/Ceph Storage Pools, Snapshot Schedules & Quotas
- `ovn-network-acls-and-oci-images` - OVN Tenant Network ACLs & Pinned OCI Runtime Hygiene

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 749115672c98dd54add698e765912563b46a674cb360424fa4401467a2632378`)
- Verified `stateRoot`: `sha256-b197b6d847c444d9646fe7275da2bee408fbdf961062d640ff4240b927fec686`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/incus-lxc-oci-cluster-storage-pack/build.mjs
node examples/incus-lxc-oci-cluster-storage-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
