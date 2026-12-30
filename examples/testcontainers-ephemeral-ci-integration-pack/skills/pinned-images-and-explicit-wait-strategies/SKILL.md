---
name: pinned-images-and-explicit-wait-strategies
description: Pin container image tags/digests and use deterministic WaitStrategies instead of brittle fixed sleeps.
---
# Deterministic Image Pinning & Readiness Wait Strategies

## Operational Guidance
- Pin exact image versions and digests (for example postgres:16.4-alpine@sha256:...) in Testcontainers definitions so upstream latest tag updates never break CI suites overnight.
- Configure explicit WaitStrategies (HTTP status + body check, SQL query readiness, or exact log-line occurrences count) with bounded startup timeouts rather than arbitrary Thread.sleep delays.
