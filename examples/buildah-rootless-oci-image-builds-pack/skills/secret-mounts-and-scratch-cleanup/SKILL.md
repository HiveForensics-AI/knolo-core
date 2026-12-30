---
name: secret-mounts-and-scratch-cleanup
description: Inject private registry tokens via Buildah --secret mounts and prune scratch build containers cleanly.
---
# Zero-Leak Secret Mounts & Ephemeral Scratch Cleanup

## Operational Guidance
- Pass npm/pip/Go private credentials strictly via buildah bud --secret id=... instead of --build-arg so secrets never leak into OCI image config history or remote cache layers.
- Clean intermediate working containers and dangling layers on persistent self-hosted build nodes with buildah rm --all and buildah prune on a scheduled maintenance timer.
