---
name: ryuk-reaper-and-rootless-ci-runners
description: Configure Ryuk resource cleanup, Docker-in-Docker/rootless sockets, and registry pull-through caches in CI.
---
# Ryuk Leak Cleanup & Pull-Through Registry Caching in CI

## Operational Guidance
- Keep Testcontainers Ryuk enabled in CI so aborted test processes never leak orphaned containers and anonymous volumes onto persistent self-hosted runners.
- Point CI runners at an internal OCI pull-through mirror (such as Zot or Harbor) via hub.image.name.prefix so Testcontainers image pulls avoid Docker Hub anonymous rate limits.
