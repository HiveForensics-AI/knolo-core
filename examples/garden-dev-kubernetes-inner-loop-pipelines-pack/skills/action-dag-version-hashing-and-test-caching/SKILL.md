---
name: action-dag-version-hashing-and-test-caching
description: Declare explicit Garden Build, Deploy, Run, and Test action dependencies so unchanged subgraphs reuse cached results.
---
# Declarative Action DAGs & Content-Hashed Test Caching

## Operational Guidance
- Model container builds, DB migration Run actions, Helm/Kubernetes Deploy actions, and integration Test actions cleanly with explicit include/exclude file globs so unrelated doc edits never invalidate build/test hashes.
- Share a remote Kubernetes cluster-buildkit builder and container registry across developers and CI so warm layer caches slash PR environment spin-up times.
