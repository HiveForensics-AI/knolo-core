# Cilium KubeProxyReplacement & BPF Map Capacity

## Datapath Sizing & Conntrack Safety
- Run Cilium with `kubeProxyReplacement=true` (`KubeProxyReplacement`) on Linux >= 5.10 kernels to eliminate O(N) iptables chains and unlock Direct Server Return (DSR) and socket-level load balancing.
- Size `bpf-ct-global-tcp-max` and `bpf-nat-global-max` (or enable `bpf-map-dynamic-size-ratio`) on high-churn nodes; an exhausted eBPF conntrack table silently drops new SYN packets without obvious pod logs.
- Monitor `cilium_bpf_map_pressure` Prometheus metrics and alert above `0.80` before connection drops begin.\n