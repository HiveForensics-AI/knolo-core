---
name: glusterfs-replica3-quorum-and-split-brain
description: Prevent GlusterFS split-brain file corruption by always deploying Replica-3 or Replica-2+Arbiter volumes with server/client quorum enabled.
---
# GlusterFS Quorum & Split-Brain Prevention

## Volume Architecture
- Never deploy plain 2-way replicated (`replica 2`) volumes in production—use `replica 3` or `replica 3 arbiter 1` with `cluster.quorum-type auto` and `cluster.server-quorum-type server` so a partitioned brick goes read-only instead of creating split-brain divergence.
- Monitor `gluster volume heal <vol> info` and `info split-brain` continuously; alert on any non-zero pending heal count that persists longer than 15 minutes.
- Never write directly into underlying brick directories (`/bricks/...`) bypassing the Gluster mount—direct brick edits skip extended attributes (`trusted.afr.*`) and trigger immediate split-brain.
