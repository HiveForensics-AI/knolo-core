---
name: promotion-gates-and-matrix-deduplication
description: Use Drone promote events and explicit when.event/branch filters to prevent redundant tag and branch builds.
---
# Controlled Promote Workflows & Event Trigger Hygiene

## Operational Guidance
- Gate staging and production rollouts behind explicit trigger: { event: [promote], target: [staging, production] } pipelines so releases remain auditable and reversible via drone build promote.
- Separate fast lint/test pipelines from slow release pipelines using when.event and path/branch conditions to keep PR feedback latency under five minutes.
