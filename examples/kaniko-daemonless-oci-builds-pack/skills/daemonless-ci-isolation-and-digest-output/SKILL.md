---
name: daemonless-ci-isolation-and-digest-output
description: Build OCI images inside unprivileged Kubernetes pods with Kaniko without mounting host docker.sock.
---
# Daemonless Pod Isolation & Immutable Digest Output

## Operational Guidance
- Run Kaniko executor inside ephemeral CI pods with no host docker.sock mount and explicit --digest-file=/workspace/image-digest so downstream deploy and Cosign signing steps consume the exact SHA-256 digest.
- Pass --reproducible and --single-snapshot when appropriate to strip nondeterministic timestamps and avoid bloated multi-layer filesystem diffs in final distroless stages.
