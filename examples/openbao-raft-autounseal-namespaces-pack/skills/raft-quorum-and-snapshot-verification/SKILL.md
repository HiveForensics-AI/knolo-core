---
name: raft-quorum-and-snapshot-verification
description: Operate 3- or 5-node OpenBao Raft clusters with autopilot dead-server cleanup and verified snapshot backups.
---
# OpenBao Raft Quorum Hygiene & Automated Snapshot Drills

## Operational Guidance
- Deploy an odd number of Raft voters (3 or 5) across separate failure domains with autopilot.min_quorum set and cleanup_dead_servers=true so failed pods do not silently degrade fault tolerance.
- Schedule periodic bao operator raft snapshot save uploads encrypted at rest and restore snapshots into an isolated verification cluster to confirm unseal keys and storage integrity.
