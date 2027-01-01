---
name: ha-replicated-quorum-and-split-brain-guards
description: Deploy primary/backup Artemis pairs with ZooKeeper/Pluggable Quorum vote protection.
---
# Replicated HA Pairs & Quorum Split-Brain Prevention

## Operational Guidance
- Enable check-for-live-server=true and vote-on-replication-failure=true with an odd-numbered quorum (3+ nodes or ZooKeeper quorum manager) to prevent dual-primary split-brain.
- Test graceful failback and client reconnect URLs with ha=true and reconnectAttempts=-1 in staging before enabling automatic backup promotion.
