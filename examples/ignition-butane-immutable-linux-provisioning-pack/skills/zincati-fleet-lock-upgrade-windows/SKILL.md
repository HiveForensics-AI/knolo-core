---
name: zincati-fleet-lock-upgrade-windows
description: Control Fedora CoreOS OS auto-upgrades safely with Zincati periodic windows and FleetLock quorum locks.
---
# Zincati Maintenance Windows & FleetLock Coordinated Reboots

## Operational Guidance
- Configure Zincati updates.strategy=periodic (explicit off-peak UTC maintenance windows) or updates.strategy=fleet_lock backed by Airlock/etcd so OS reboots never take down more than one quorum or worker node simultaneously.
- Disable root SSH password login completely in Butane, inject only short-lived or hardware-backed SSH keys, and treat every node as replaceable cattle re-provisioned cleanly from Git.
