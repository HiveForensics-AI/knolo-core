---
name: clusterqueue-cohorts-and-fair-sharing
description: Configure Kueue ClusterQueues, LocalQueues, and Cohort borrowing limits for shared GPU/CPU batch clusters.
---
# Kueue ClusterQueues, LocalQueues & Cohort Borrowing Limits

## Operational Guidance
- Map each team namespace to a LocalQueue pointing at a ClusterQueue with explicit nominalQuota and borrowingLimit inside a shared Cohort so idle GPU capacity is lent across teams without starving owning teams.
- Enable Kueue fairSharing weights inside Cohorts so heavy backfill teams cannot monopolize borrowed GPUs when multiple sibling queues submit jobs concurrently.
