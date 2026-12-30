---
name: cache-repo-and-snapshot-mode-tuning
description: Accelerate Kaniko builds with --cache=true, --cache-repo, --compressed-caching=false, and --snapshot-mode=redo.
---
# Kaniko Registry Layer Caching & Memory-Safe Snapshotting

## Operational Guidance
- Enable --cache=true --cache-repo=<registry>/cache --cache-copy-layers --cache-ttl=168h so dependency-installation layers reuse cached registry blobs across ephemeral Kubernetes build pods.
- Set --snapshot-mode=redo and --compressed-caching=false on memory-constrained CI runners to trade a small amount of scratch disk I/O for dramatically lower Kaniko RSS memory usage and fewer OOM kills.
