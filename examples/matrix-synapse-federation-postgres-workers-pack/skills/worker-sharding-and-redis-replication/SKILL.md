---
name: worker-sharding-and-redis-replication
description: Offload federation senders, sync loops, and media repos onto dedicated Synapse workers via Redis.
---
# Synapse Multi-Worker Sharding & Redis Replication Streams

## Operational Guidance
- Split federation_sender, client_reader, sync, and media_repository onto dedicated worker processes connected over an internal authenticated Redis instance once concurrent users or federated room counts grow.
- Route specific client and federation endpoints cleanly in NGINX/HAProxy to worker pools while keeping the main process dedicated to event persistence and room state resolution.
