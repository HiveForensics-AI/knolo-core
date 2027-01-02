---
name: aks-cilium-cni-and-overlay-networking
description: Scale Azure AKS networking cleanly with Azure CNI Overlay powered by Cilium eBPF, eliminating kube-proxy bottlenecks and VNet IP exhaustion.
---
# AKS Networking: Azure CNI Overlay + Cilium

## Dataplane Standards
- Provision new `azure-aks` clusters with **Azure CNI Overlay** (`network_plugin_mode = "overlay"`) + **`network_data_plane = "cilium"`** so pods draw IPs from a private overlay CIDR (saving scarce corporate VNet RFC1918 space) while Cilium eBPF replaces slow iptables `kube-proxy` and enforces L3/L4/L7 NetworkPolicies.
- Always separate **System Node Pools** (`mode: System`, tainted `CriticalAddonsOnly=true:NoSchedule`) from **User Node Pools** so heavy application memory leaks or CPU bursts can never evict CoreDNS or metrics-server.
- Use **Standard Tier** (Uptime SLA 99.95% with Availability Zones) on production clusters rather than Free Tier.
