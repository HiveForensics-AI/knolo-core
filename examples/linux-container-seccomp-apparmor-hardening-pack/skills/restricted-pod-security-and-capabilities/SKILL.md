---
name: restricted-pod-security-and-capabilities
description: Enforce Kubernetes Restricted Pod Security Standards with drop ALL capabilities and non-root execution.
---
# Pod Security Restricted Profile, Capability Drops & Non-Root UIDs

## Least-Privilege Container Specs
- Enforce `runAsNonRoot: true`, `allowPrivilegeEscalation: false`, `readOnlyRootFilesystem: true`, and `capabilities.drop: ["ALL"]` across every production container, mounting only bounded `emptyDir` scratch volumes where writes are required.
- Never mount `/var/run/docker.sock`, `/proc`, `/sys`, or host `/etc` into application pods, and disable `automountServiceAccountToken: false` on pods that do not call the Kubernetes API.
