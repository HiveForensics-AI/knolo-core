# Backfill runbook

Backfill with keyset pagination: `WHERE id > $1 ORDER BY id LIMIT 5000`, one
committed transaction per batch, and never `OFFSET`.

Use `IS DISTINCT FROM` in the `UPDATE` so reruns are idempotent. Sleep between
batches and slow down when `pg_stat_replication.replay_lag` grows.

Keep HOT updates possible: do not index the new column until the backfill is
finished, and consider `fillfactor` below 100. Watch `n_dead_tup` and
`n_tup_hot_upd` in `pg_stat_user_tables`. Long transactions, idle sessions,
and stale replication slots hold back the xmin horizon so `VACUUM` cannot
reclaim dead tuples.
