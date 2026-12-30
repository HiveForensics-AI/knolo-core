---
name: cosign-verify-and-ipfs-encryption
description: Enforce Cosign signature verification on nerdctl pull/run and manage OCI encrypted images safely.
---
# Native Cosign Signature Verification & Image Hygiene

## Operational Guidance
- Pass --verify=cosign with pinned --cosign-key or keyless OIDC identity flags on nerdctl pull/run in security-sensitive jump hosts so unsigned images fail closed before execution.
- Schedule periodic nerdctl system prune --volumes carefully on CI hosts (filtering by age/labels) so BuildKit caches and pulled test layers do not exhaust root partitions.
