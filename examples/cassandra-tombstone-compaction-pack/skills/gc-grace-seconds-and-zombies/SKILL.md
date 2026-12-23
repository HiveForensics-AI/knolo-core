# `gc_grace_seconds` and Anti-Entropy Repair Discipline

Tombstones cannot be physically purged during compaction until they are older than `gc_grace_seconds` (default `864000` seconds = **10 days**). Breaking the relationship between repair cadence and `gc_grace_seconds` silently brings deleted rows back from the dead (**zombie data**)!

## Non-negotiable repair invariant

- Run full incremental/subrange **anti-entropy repair** (`nodetool repair` or Cassandra Reaper) across EVERY replica within EVERY `gc_grace_seconds` window (for example repair weekly when `gc_grace_seconds = 10 days`).
- If a node stays offline LONGER than `gc_grace_seconds`, **DO NOT** simply start it back up! If it missed tombstones that surviving nodes already purged after `gc_grace_seconds`, bringing that stale node online will stream old deleted data back to healthy replicas via read-repair! Wipe and bootstrap it cleanly as a fresh replacement node (`-Dcassandra.replace_address_first_boot=...`) instead!
- Never drop `gc_grace_seconds` to `0` on multi-replica (`RF > 1`) tables unless the table NEVER executes deletes/TTLs or uses pure append-only TWCS whole-SSTable drops.
