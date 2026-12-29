# MVCC Compaction, Defragmentation, and `NOSPACE` Alarm Recovery

Because etcd keeps full MVCC revision history in its BoltDB backend (`db`), failing to compact old revisions hits `--quota-backend-bytes` (default `2 GiB`, recommended production cap `<= 8 GiB`), raising the `NOSPACE` alarm and freezing ALL writes cluster-wide into read-only maintenance mode!

## Exact 4-step `NOSPACE` recovery sequence

1. Inspect `etcdctl endpoint status --write-out=table` and `etcdctl alarm list` to check `DB SIZE`, `IN USE` size, and active `NOSPACE` alarms.
2. Compact old revisions up to the current revision (`rev=$(etcdctl endpoint status --write-out=json | ...)`; `etcdctl compact $rev`) — note compaction frees internal BoltDB pages ONLY for reuse, it does NOT shrink the on-disk file size reported against quota!
3. Defragment members **ONE BY ONE** (`etcdctl defrag --endpoints=https://<member>:2379`), starting with followers and doing the leader LAST (or transferring leadership first via `etcdctl move-leader`) because `defrag` pauses reads/writes on that member while rewriting the BoltDB file!
4. Clear the alarm (`etcdctl alarm disarm`) and verify writes succeed again; configure periodic `--auto-compaction-retention` (for example `1` hour) so `NOSPACE` never recurs.
