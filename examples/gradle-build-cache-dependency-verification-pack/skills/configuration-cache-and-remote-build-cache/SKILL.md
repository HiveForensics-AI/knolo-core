---
name: configuration-cache-and-remote-build-cache
description: Cut CI build latency dramatically while keeping remote build caches poison-proof.
---
# Configuration Cache & Remote HTTP Build Cache

## Operational Guidance
- Enable org.gradle.configuration-cache=true and org.gradle.caching=true, allowing remote cache pushes strictly from trusted protected CI branches while PRs read-only.
- Avoid non-deterministic timestamps or absolute paths in custom task inputs so Gradle task outputs remain cache-hit compatible across developer and CI machines.
