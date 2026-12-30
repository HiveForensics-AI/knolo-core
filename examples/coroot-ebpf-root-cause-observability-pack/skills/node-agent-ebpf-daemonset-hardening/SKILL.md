---
name: node-agent-ebpf-daemonset-hardening
description: Deploy coroot-node-agent as a resource-bounded DaemonSet with verified Linux kernel BTF support.
---
# Coroot eBPF Node-Agent Deployment & Resource Bounds

## Operational Guidance
- Verify worker node kernels expose /sys/kernel/btf/vmlinux (Linux 5.4+) before deploying coroot-node-agent so eBPF probes capture TCP connections, HTTP/gRPC/Postgres/Redis latencies, and continuous CPU profiles without app code changes.
- Configure explicit memory limits and scrape intervals on coroot-node-agent DaemonSet pods and monitor agent restarts across heterogeneous kernel upgrades.
