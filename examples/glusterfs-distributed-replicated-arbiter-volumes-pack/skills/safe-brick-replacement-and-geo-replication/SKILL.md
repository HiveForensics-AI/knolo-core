---
name: safe-brick-replacement-and-geo-replication
description: Swap failed storage bricks cleanly and mirror critical volumes asynchronously across regions.
---
# Zero-Downtime Brick Replacement & Geo-Replication

## Operational Guidance
- Use gluster volume replace-brick <vol> <old> <new> commit force only after confirming replica peers are online and monitoring heal completion to zero pending entries.
- Enable GlusterFS TLS transport (client.ssl / server.ssl) with internal PKI certificates when spanning untrusted networks.
