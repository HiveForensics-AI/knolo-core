---
name: hci-node-quorum-and-upgrade-readiness
description: Validate Harvester 3-node management quorum, Longhorn volume health, and VM live-migration readiness before upgrades.
---
# Harvester HCI Quorum & Pre-Upgrade Readiness Checks

## Operational Guidance
- Run at least 3 management nodes in Harvester HCI clusters so RKE2 etcd and Longhorn maintain high availability during rolling OS upgrades and automatic node maintenance drains.
- Before starting any Harvester upgrade, verify zero degraded Longhorn volumes, sufficient free disk headroom for OS image staging, and live-migration eligibility on every running VM.
