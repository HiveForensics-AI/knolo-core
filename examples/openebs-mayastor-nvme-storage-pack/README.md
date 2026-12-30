# OpenEBS Mayastor NVMe-oF Storage Pools, Replication Topology & Hugepages Tuning Knowledge Pack

Original Apache-2.0 engineering runbook covering OpenEBS Mayastor SPDK io-engine hugepages/CPU pinning, DiskPool topology spread, and NVMe-oF multipath failover.

## Included Skills
- `spdk-hugepages-and-core-isolation` - Mayastor SPDK Hugepages & Dedicated CPU Core Pinning
- `diskpool-topology-and-replica-placement` - DiskPool Topology Spread & Replica Rebuild Guardrails
- `nvme-tcp-multipath-and-volume-snapshots` - NVMe-oF TCP Failover & Thin-Provisioning Capacity Alerts

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: b8f29dd919549bd2e92bc50935e802e25087b5d11bb4070c68e7dd0000fa2e31`)
- Verified `stateRoot`: `sha256-8a0fba59994f34a34ef2f68f7c2fb59a06efccccdcba3b1067a9b036f2994ca1`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/openebs-mayastor-nvme-storage-pack/build.mjs
node examples/openebs-mayastor-nvme-storage-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
