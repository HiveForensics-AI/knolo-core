---
name: replica3-and-arbiter-split-brain-guards
description: Avoid split-brain metadata divergence across GlusterFS volumes with strict server quorum.
---
# Replica-3 / Arbiter Quorum & Split-Brain Prevention

## Operational Guidance
- Always deploy replica 3 or replica 3 arbiter 1 volumes with cluster.quorum-type auto and cluster.server-quorum-type server instead of fragile replica-2 pairs.
- Inspect gluster volume heal <vol> info split-brain regularly and resolve rare split-brains explicitly via gluster volume heal split-brain source-brick rather than deleting GFIDs blindly.
