# containerd OverlayFS Snapshotter & Garbage Collection Hygiene

## Operational Rules
- Mount `/var/lib/containerd` on a dedicated XFS (with `ftype=1`) or ext4 partition separate from `/` so runaway container writable layers or image pulls cannot freeze node system daemons.
- Tune kubelet `imageGCHighThresholdPercent` and `imageGCLowThresholdPercent` alongside containerd garbage collection so unused image snapshots are pruned before triggering node `DiskPressure` taints.
- Avoid mounting containerd overlayfs directories over NFS or unsupported filesystems without `d_type` support.
- Monitor inode utilization in addition to raw byte usage because small-file image layers can exhaust inodes long before disk capacity reaches 100 percent.

## Verification Checklist
- Confirm `df -h /var/lib/containerd` and `df -i /var/lib/containerd` stay below 75 percent utilization.
- Verify `ctr -n k8s.io snapshots ls` shows no orphaned snapshot growth over 24 hours.\n