# Venue Latency Tiers

## Principle

The reward clock starts at merge, not at submission. A bounty PR sitting unreviewed earns nothing, no matter how good the patch is. Measure a venue by its median time-to-merge before investing build time, and prefer venues whose median is under 48 hours unless the reward justifies the wait.

## Measured tiers (public repository history, Dec 2026)

| Tier | Median merge | Examples |
| --- | --- | --- |
| Fast lane | 6 min - 1.5 h | lightning-wallet-mcp (~0.1 h), prompt-layer-library (~0.5 h), postiz-app (~1.1 h) |
| Mid lane | 2 h - 24 h | small active repos (2.6 h), pollinations (~21 h) |
| Slow lane | 3-14 days | major-org feature repos (7-12 days) |
| Hardware lane | weeks | firmware/diy repos (230 h median) |

## Strategy

1. Tail fast lanes: watch fast-lane repositories for fresh bounty issues and ship a PR within the hour. Median merge in minutes means same-day payment.
2. Cache merge-latency measurements per repository and refresh daily; latency shifts when maintainer availability changes.
3. Never judge a venue by reward size alone. A 5,000-sat fast-lane bounty pays faster than a 50,000-sat slow-lane bounty and often nets more per hour of agent time.
