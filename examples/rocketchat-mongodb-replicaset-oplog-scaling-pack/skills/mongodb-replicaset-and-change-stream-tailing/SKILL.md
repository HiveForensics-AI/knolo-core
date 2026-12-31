---
name: mongodb-replicaset-and-change-stream-tailing
description: Back Rocket.Chat with a 3-node MongoDB WiredTiger replica set and sized oplog for reliable real-time updates.
---
# MongoDB Replica Set Oplog Sizing & Change-Stream Reliability

## Operational Guidance
- Run Rocket.Chat against a 3-member MongoDB WiredTiger replica set (never standalone) with MONGO_OPLOG_URL or Change Streams enabled and an oplog sized for at least 24-48 hours of peak chat volume.
- Verify MongoDB major-version compatibility matrix before upgrading Rocket.Chat, taking consistent mongodump --oplog or filesystem snapshots prior to schema migrations.
