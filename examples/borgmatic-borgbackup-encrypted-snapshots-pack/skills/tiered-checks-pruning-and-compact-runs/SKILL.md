---
name: tiered-checks-pruning-and-compact-runs
description: Schedule borgmatic check --only data with max_duration caps alongside prune and compact routines.
---
# Incremental Data Integrity Checks, Pruning & Compaction

## Operational Guidance
- Run fast repository/archives checks daily and schedule periodic data/extract checks with max_duration (e.g., 3600s) so Borg incrementally verifies every encrypted chunk across multi-TB repos without starving I/O.
- Remember that borg prune frees space only after borg compact runs (executed from a trusted non-append-only admin schedule), and test full borgmatic extract restores regularly.
