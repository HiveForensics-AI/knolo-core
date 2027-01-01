---
name: decentralized-nsqd-and-nsqlookupd-ha
description: Eliminate single-broker bottlenecks by co-locating nsqd producers with redundant nsqlookupd nodes.
---
# Decentralized nsqd Topology & Multi-nsqlookupd Discovery

## Operational Guidance
- Run at least two independent nsqlookupd instances and configure every nsqd and consumer with all lookupd addresses so discovery survives any single lookupd outage.
- Remember NSQ guarantees at-least-once delivery without strict global ordering, so design downstream channel consumers to be idempotent.
