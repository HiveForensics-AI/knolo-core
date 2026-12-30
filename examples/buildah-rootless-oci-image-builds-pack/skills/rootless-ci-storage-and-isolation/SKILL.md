---
name: rootless-ci-storage-and-isolation
description: Run Buildah rootless container builds inside unprivileged Kubernetes pods using native overlay or vfs.
---
# Rootless Buildah CI Storage Drivers & Unprivileged Isolation

## Operational Guidance
- Configure Buildah with storage-driver=overlay (kernel 5.13+ unprivileged overlay or fuse-overlayfs) and explicit --isolation=chroot inside ephemeral CI pods so builds never require a privileged Docker daemon or host docker.sock.
- Use buildah bud --layers --cache-from/--cache-to against an internal OCI cache repository so stateless runners share compiled dependency layers cleanly.
