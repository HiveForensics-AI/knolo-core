---
name: resource-check-throttling-and-version-pinning
description: Tune Concourse check_every intervals and pin custom resource_types digests to avoid API rate limits.
---
# Resource Check-Interval Hygiene & Digest-Pinned Resource Types

## Operational Guidance
- Set realistic check_every intervals (e.g., 5m or webhook_token triggers) on Git and OCI registry resources so hundreds of pipelines do not exhaust GitHub/Docker Hub rate limits.
- Pin custom resource_types to explicit immutable digests and use serial_groups on shared staging/production deployment jobs to prevent concurrent state mutations.
