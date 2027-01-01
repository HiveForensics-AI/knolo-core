---
name: storage-classes-and-ec-vs-replication
description: Combine hot replicated SSD tiers with cold erasure-coded HDD tiers using MooseFS chunkserver labels.
---
# Storage Classes, Goal/EC Policies & Label Topology

## Operational Guidance
- Assign rack/media labels (such as S for SSD, H for HDD, R1/R2 for racks) on chunkservers and express placement via mfsscadmin storage classes.
- Keep active random-write database or VM files on replicated classes while applying EC (e.g., ec4+2 or ec8+2) to immutable archival directories.
