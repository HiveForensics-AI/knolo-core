---
name: daemonless-digest-preserving-promotion
description: Promote multi-arch container images between registries with skopeo copy --all --preserve-digests.
---
# Daemonless Multi-Arch Promotion with Preserved Digests

## Operational Guidance
- Use skopeo copy --all --preserve-digests docker://staging/app@sha256:... docker://prod/app:v1.4.2 in CI so multi-architecture manifest lists promote without a Docker daemon and without breaking Cosign digest signatures.
- Verify source and destination manifests via skopeo inspect --raw before and after promotion to confirm every platform descriptor (linux/amd64, linux/arm64) transferred intact.
