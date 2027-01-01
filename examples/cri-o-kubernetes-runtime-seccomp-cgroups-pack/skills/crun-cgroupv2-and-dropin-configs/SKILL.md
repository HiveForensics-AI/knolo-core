---
name: crun-cgroupv2-and-dropin-configs
description: Keep CRI-O fast and upgrade-safe on Linux Kubernetes worker nodes.
---
# crun Runtime, systemd cgroup v2 & Drop-In Config Hygiene

## Operational Guidance
- Place node customizations in numbered /etc/crio/crio.conf.d/ drop-in files rather than editing /etc/crio/crio.conf directly, setting cgroup_manager = systemd and conmon_cgroup = pod.
- Prefer crun over runc for lower container startup latency and memory overhead while pinning exact minor CRI-O versions to match kubelet.
