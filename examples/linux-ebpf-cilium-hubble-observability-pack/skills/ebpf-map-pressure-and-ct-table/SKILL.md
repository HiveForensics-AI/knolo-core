---
name: ebpf-map-pressure-and-ct-table
description: Prevent Cilium/eBPF BPF map exhaustion, conntrack table overflow, and security identity cardinality explosions.
---
# eBPF Conntrack Map Sizing, Identity Churn & Memory Ceilings

## Kernel Map Hygiene
- Watch `cilium_bpf_map_pressure` across `ct_tcp`, `ct_any`, and `lb4_backends` maps; alert above 75% utilization before new pod connections start dropping with `CT_MAP_INSERT_FAILED`.
- Exclude volatile pod labels (commit SHA, timestamp, random job nonce) from security identity calculation so Cilium identity cardinality stays well under the 64K cluster limit.
