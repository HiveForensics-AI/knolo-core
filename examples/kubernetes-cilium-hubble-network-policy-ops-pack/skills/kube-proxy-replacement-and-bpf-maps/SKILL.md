---
name: kube-proxy-replacement-and-bpf-maps
description: Eliminate iptables O(N) service latency with Cilium eBPF socket-level load balancing.
---
# kube-proxy Replacement & BPF Conntrack Map Sizing

## Operational Guidance
- Enable kubeProxyReplacement=true with native routing (or Geneve/VXLAN) and size bpf.ctTcpMax / bpf.natMax to match peak pod connection density.
- Run cilium status --wait and cilium connectivity test in staging before upgrading Cilium minor versions.
