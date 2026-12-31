---
name: ha-dqlite-quorum-and-snap-channel-pinning
description: Run 3+ voter nodes for MicroK8s Dqlite HA and pin exact snap minor release tracks with refresh holds.
---
# Dqlite 3-Node Quorum & Controlled Snap Upgrade Tracks

## Operational Guidance
- Join at least 3 nodes into a MicroK8s HA cluster so Dqlite maintains Raft quorum across single-node failures, verifying voter status regularly with microk8s status.
- Pin MicroK8s to an explicit minor track (e.g., 1.31/stable) and configure snap refresh --hold during production freeze windows so automatic snap refreshes never trigger unplanned control-plane restarts.
