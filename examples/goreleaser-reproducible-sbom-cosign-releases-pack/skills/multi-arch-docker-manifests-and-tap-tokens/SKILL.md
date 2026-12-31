---
name: multi-arch-docker-manifests-and-tap-tokens
description: Publish multi-arch OCI manifests via docker_manifests and scope Homebrew tap tokens tightly.
---
# Multi-Arch OCI Manifests & Scoped Distribution Credentials

## Operational Guidance
- Build linux/amd64 and linux/arm64 images cleanly with dockers + docker_manifests (or ko) and sign the manifest digest with docker_signs so Kubernetes clusters pull verified multi-arch images.
- Use a fine-grained repository token restricted solely to the Homebrew tap repository for brews publishing, keeping release workflows gated to signed protected tags.
