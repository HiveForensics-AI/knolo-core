---
name: directfs-and-overlay-io-optimization
description: Reduce gVisor filesystem serialization overhead with directfs and writable memory/tmpfs overlays.
---
# gVisor DirectFS & Ephemeral Overlay I/O Optimization

## Operational Guidance
- Enable --directfs=true (default in modern runsc) and --overlay2=all:self (or root:memory for small build sandboxes) so read/write container layers avoid excessive Gofer RPC round-trips.
- Mount high-churn scratch paths (/tmp, build caches) on Kubernetes emptyDir volumes backed by local NVMe or memory rather than writing thousands of small files through host-mounted network volumes.
