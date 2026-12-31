---
name: hermetic-tasks-and-digest-pinned-bundles
description: Pin Tekton remote Task bundles and step container images by immutable SHA-256 digest.
---
# Digest-Pinned Tekton Bundles & Least-Privilege ServiceAccounts

## Operational Guidance
- Reference remote Tasks via the bundles resolver with immutable @sha256 digests and pin every step image by digest so upstream tag mutations cannot inject code into CI builds.
- Bind each PipelineRun to a dedicated ServiceAccount with only the registry push secret required for its target repository, avoiding cluster-wide build credentials.
