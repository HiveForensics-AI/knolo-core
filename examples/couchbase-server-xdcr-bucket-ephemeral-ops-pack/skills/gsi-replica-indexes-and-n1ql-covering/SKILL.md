---
name: gsi-replica-indexes-and-n1ql-covering
description: Keep N1QL queries sub-millisecond and resilient to single index-node restarts.
---
# Covering GSI Indexes, Replicas & Query Plans

## Operational Guidance
- Create GSI indexes with num_replica >= 1 across separate server groups and design covering indexes so N1QL avoids extra KV fetch round trips.
- Use prepared statements and inspect EXPLAIN plans to eliminate unintended PrimaryScan operators in production code.
