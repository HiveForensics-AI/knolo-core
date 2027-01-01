---
name: readwritesplit-and-causal-reads
description: Offload SELECT traffic to MariaDB replicas without serving stale reads after writes.
---
# Read/Write Splitting & Causal Read Consistency

## Operational Guidance
- Enable causal_reads=local or global with causal_reads_timeout and master_accept_reads=false (or calibrated weights) so read-after-write flows remain consistent.
- Set slave_selection_criteria=LEAST_BEHIND_MASTER and max_slave_replication_lag to automatically route around lagging replicas.
