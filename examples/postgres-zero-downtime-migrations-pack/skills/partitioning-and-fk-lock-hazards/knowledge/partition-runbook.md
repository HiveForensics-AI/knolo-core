# Partition and foreign key runbook

`ADD FOREIGN KEY` takes `SHARE ROW EXCLUSIVE` on both the referencing and the
referenced table. Add it `NOT VALID` inside a transaction with
`lock_timeout`, then run `VALIDATE CONSTRAINT` separately.

Before `ATTACH PARTITION`, add a `CHECK` constraint matching the partition
bounds `NOT VALID`, validate it, and build the parent's indexes on the
child concurrently, so the attach does not scan under `ACCESS EXCLUSIVE`.

On PostgreSQL 14 and later, remove partitions with
`DETACH PARTITION ... CONCURRENTLY`. If it is interrupted, find the
partition with `pg_inherits.inhdetachpending` and run
`DETACH PARTITION ... FINALIZE`.
