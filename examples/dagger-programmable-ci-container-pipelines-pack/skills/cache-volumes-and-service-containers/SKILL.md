---
name: cache-volumes-and-service-containers
description: Mount Dagger CacheVolume directories for package managers and wire ephemeral service containers cleanly.
---
# BuildKit CacheVolumes & Ephemeral Integration Services

## Operational Guidance
- Use dag.cacheVolume("go-mod-cache") / pnpm / Cargo cache mounts alongside pinned base images and narrow source directory ignore filters so unchanged files keep BuildKit cache hits near 100%.
- Attach ephemeral Postgres, Redis, or Kafka containers via withServiceBinding() directly inside Dagger test functions so integration suites run deterministically in parallel without shared CI database leaks.
