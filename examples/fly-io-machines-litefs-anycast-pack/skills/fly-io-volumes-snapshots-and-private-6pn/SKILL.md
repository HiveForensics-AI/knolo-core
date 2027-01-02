---
name: fly-io-volumes-snapshots-and-private-6pn
description: Protect stateful Fly.io Volumes from host failures using redundant volumes + snapshots, communicate over 6PN .internal DNS, and stage secret rotations.
---
# Volumes, 6PN Private Networking & Secrets

## Storage & Security
- Remember Fly Volumes are local NVMe slices pinned to a single physical host—never rely on a single un-replicated Volume for critical data; always pair with replication (LiteFS/Postgres HA) **plus** automated daily snapshots (`snapshot_retention = 14`) and off-platform S3 backups.
- Route all service-to-service traffic over Fly's encrypted **6PN private IPv6 network** (`app-name.internal:port`) rather than traversing public Anycast IPs.
- Use `fly secrets set --stage` when rotating multiple interdependent secrets so they apply atomically on the next `fly deploy` instead of triggering multiple staggered machine restarts.
