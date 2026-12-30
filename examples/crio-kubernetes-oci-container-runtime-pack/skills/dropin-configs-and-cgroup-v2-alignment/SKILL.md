---
name: dropin-configs-and-cgroup-v2-alignment
description: Manage CRI-O settings via numbered /etc/crio/crio.conf.d/ drop-ins aligned with kubelet systemd cgroups.
---
# CRI-O Drop-In Config Hygiene & Systemd Cgroup v2 Alignment

## Operational Guidance
- Store cluster overrides inside numbered files under /etc/crio/crio.conf.d/ (for example 10-cgroups.conf, 20-runtimes.conf) rather than editing /etc/crio/crio.conf directly so package upgrades never clobber production runtime tuning.
- Pin conmon_cgroup="pod" and cgroup_manager="systemd" in crio config matching kubelet cgroupDriver=systemd to avoid dual-hierarchy memory accounting bugs on cgroup v2 Linux nodes.
