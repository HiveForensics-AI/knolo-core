---
name: giterminism-and-content-based-image-tagging
description: Enforce werf giterminism rules so every container build and Kubernetes release reproduces strictly from Git commits.
---
# Strict Giterminism & Content-Addressable Image Stages

## Operational Guidance
- Keep werf-giterminism.yaml strict (avoiding unrestricted allowEnvVariables or allowUncommitted flags) so werf converge produces identical image stage digests and Helm manifests from any CI runner.
- Leverage werf's content-based tagging and shared OCI stage storage so unchanged service layers skip rebuilds and pod restarts automatically during monorepo deploys.
