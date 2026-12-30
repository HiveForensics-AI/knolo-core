---
name: validation-overrides-and-feed-backpressure
description: Guard destructive Vespa schema edits with validation-overrides.xml and throttle vespa-feed-client bursts.
---
# Safe Application Package Deploys & Backpressure-Aware Feeding

## Operational Guidance
- Rely on Vespa deploy safety checks to block accidental destructive schema/index removals in CI, using short-lived validation-overrides.xml only for peer-reviewed planned migrations.
- Feed documents via vespa-feed-client with adaptive concurrency and explicit timeout/retry settings while monitoring proton.documentdb.matching.query_latency so bulk backfills do not degrade live search p99.
