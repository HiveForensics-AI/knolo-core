---
name: scheduled-werf-cleanup-and-registry-gc
description: Schedule werf cleanup against live cluster namespaces and Git history to keep OCI registries lean.
---
# Automated werf cleanup & Safe OCI Registry Pruning

## Operational Guidance
- Run a scheduled CI job executing werf cleanup with read-only kubeconfig access to active namespaces so images referenced by running Pods, StatefulSets, or recent Git tags are preserved while stale stages are purged.
- Configure cleanup.keepPolicies explicitly for release branches and tags so emergency rollbacks always find their exact image digests intact.
