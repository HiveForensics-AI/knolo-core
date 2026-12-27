---
name: galera-quorum-garbd-and-bootstrap
description: Prevent MariaDB Galera split-brain and accidental data-loss bootstraps by running odd node counts and checking grastate.dat safe_to_bootstrap.
---
# MariaDB Galera Quorum & Bootstrap Safety

## Quorum Invariants
- Always run an odd number of voting members (`3` or `5` nodes, or `2 DB nodes + 1 garbd` arbitrator in a third failure domain) in `galera`—a 2-node cluster without an arbitrator loses quorum and halts writes on any single-node failure.
- After a full cluster power outage, inspect `/var/lib/mysql/grastate.dat` on **every** node and bootstrap (`galera_new_cluster`) strictly from the node with `safe_to_bootstrap: 1` (or highest `seqno` verified via `mysqld --wsrep-recover`), never randomly.
- Enforce `innodb_autoinc_lock_mode=2`, `binlog_format=ROW`, and primary keys on **every** InnoDB table (tables without PKs break Galera replication order and deletes).
