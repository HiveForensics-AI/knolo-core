---
name: control-plane-isolation-and-konnectivity
description: Keep k0s controllers dedicated from worker workloads and verify Konnectivity agent tunnels for API access.
---
# Dedicated k0s Controllers & Konnectivity Egress Tunnels

## Operational Guidance
- Run 3 dedicated k0s controller nodes without --enable-worker in production so kube-apiserver and embedded etcd remain isolated from tenant pod CPU/memory spikes and containerd restarts.
- Verify konnectivity-agent pods stay Ready across worker nodes when controllers sit in a separate network segment, because kubectl exec, logs, and validating webhooks traverse the Konnectivity reverse tunnel.
