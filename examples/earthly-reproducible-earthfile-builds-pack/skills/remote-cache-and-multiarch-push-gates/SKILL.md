---
name: remote-cache-and-multiarch-push-gates
description: Accelerate CI with --remote-cache and gate --push multi-arch builds cleanly after integration tests pass.
---
# Remote BuildKit Caching & Multi-Arch Push Guardrails

## Operational Guidance
- Configure --remote-cache backed by your OCI registry (or Earthly Satellites) in CI pipelines so ephemeral runners reuse compiled layers across pull requests.
- Keep earthly --push strictly behind passing +test and +integration targets, and use BUILD --platform=linux/amd64 --platform=linux/arm64 +docker to publish unified multi-arch manifests atomically.
