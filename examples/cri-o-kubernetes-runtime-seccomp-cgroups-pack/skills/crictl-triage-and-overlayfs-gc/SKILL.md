---
name: crictl-triage-and-overlayfs-gc
description: Inspect failing pods when kubelet is degraded and prevent /var/lib/containers from filling root disk.
---
# crictl Runtime Diagnostics & OverlayFS Disk Hygiene

## Operational Guidance
- Mount /var/lib/containers on a dedicated XFS (ftype=1) or ext4 volume and tune kubelet imageGCHighThresholdPercent alongside CRI-O pids_limit and log_size_max.
- Use crictl ps, crictl inspectp, and crictl logs directly against /var/run/crio/crio.sock during control-plane outages.
