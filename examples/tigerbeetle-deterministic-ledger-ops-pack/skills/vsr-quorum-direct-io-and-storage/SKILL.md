---
name: vsr-quorum-direct-io-and-storage
description: Operate 6-replica TigerBeetle VSR clusters on dedicated local NVMe with Direct I/O and strict clock/upgrade discipline.
---
# 6-Replica VSR Fault Tolerance & Direct-I/O NVMe Hygiene

## Operational Guidance
- Deploy production TigerBeetle clusters with 6 replicas (not 3) across isolated fault domains so the cluster stays available and safely heals silent storage corruption even when one node is down for maintenance and a second experiences a disk fault.
- Mount dedicated local NVMe volumes supporting `O_DIRECT` (never network NFS or cached thin-provisioned disks), pre-allocate the `.tigerbeetle` data file with `tigerbeetle format`, and monitor replica view changes and commit lag continuously.
