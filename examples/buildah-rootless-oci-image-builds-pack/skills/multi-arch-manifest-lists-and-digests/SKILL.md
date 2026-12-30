---
name: multi-arch-manifest-lists-and-digests
description: Build linux/amd64 and linux/arm64 images with Buildah manifest lists and export immutable SHA-256 digests.
---
# Multi-Arch Buildah Manifest Lists & Digest Pinning

## Operational Guidance
- Assemble cross-platform releases with buildah manifest create, buildah build --platform linux/amd64,linux/arm64 --manifest, and buildah manifest push --all --digestfile=digest.txt so downstream deploy and Cosign steps sign the exact index digest.
- Prefer OCI image format (--format=oci) and pass --timestamp matching git commit epoch for reproducible layer metadata across CI reruns.
