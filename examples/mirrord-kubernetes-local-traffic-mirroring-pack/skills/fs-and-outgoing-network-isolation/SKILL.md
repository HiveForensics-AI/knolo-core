---
name: fs-and-outgoing-network-isolation
description: Configure mirrord fs.mode=read and explicit outgoing/env filters to avoid mutating remote pod files or queues.
---
# Read-Only Remote FS & Outgoing Side-Effect Guardrails

## Operational Guidance
- Set feature.fs.mode=read (or localwithoverrides for specific config/secret mount paths) so local processes read cluster ConfigMaps and Secrets without writing back into remote pod volumes.
- Exclude sensitive environment variables and configure outgoing.ignore_localhost=true (or explicit local DB overrides) when testing destructive writes so mirrored requests do not duplicate writes into shared staging Kafka topics or payment sandboxes.
