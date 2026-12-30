---
name: corosync-quorum-and-watchdog-fencing
description: Isolate Proxmox Corosync traffic on redundant dedicated links with odd-node quorum or QDevice.
---
# Corosync Network Isolation, Odd-Node Quorum & HA Fencing

## Operational Guidance
- Dedicate low-latency physical NICs or dual Corosync rings (ring0 + ring1) separate from Ceph replication and VM backup traffic so storage saturation never causes Corosync token timeouts and spurious node fencing.
- Maintain an odd number of cluster votes (3+ nodes, or an external corosync-qdevice witness for 2-node labs) and verify hardware watchdog support (ipmi_watchdog/iTCO_wdt) before enabling Proxmox HA groups.
