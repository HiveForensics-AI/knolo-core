---
name: rack-aware-replication-and-raft-masters
description: Configure odd-numbered SeaweedFS Raft masters and rack/datacenter-aware volume placement codes.
---
# SeaweedFS Raft Master Quorum & Placement Replication

## Operational Guidance
- Deploy 3 or 5 SeaweedFS Masters across distinct failure domains and choose explicit replication strings (010 across racks, 100 across datacenters) rather than 000 for any durable bucket.
- Keep volumeSizeLimitMB balanced (e.g. 30000 MB) and pre-assign -max volume counts per disk based on physical capacity so volume servers never hit 100% disk full before master rebalancing runs.
