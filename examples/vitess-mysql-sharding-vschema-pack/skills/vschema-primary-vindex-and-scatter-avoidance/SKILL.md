# Vitess VSchema Primary Vindex Design & Avoiding Scatter Queries

## Enforcing PrimaryVindexLocality
In sharded Vitess keyspaces, VTGate routes queries using the table's Primary Vindex defined in the VSchema.
- Choose a Primary Vindex (`xxhash` or `unicode_loose_xxhash` on `tenant_id` / `account_id`) shared across co-located parent and child tables (`PrimaryVindexLocality`) so high-frequency joins and single-shard transactions stay confined to one shard without 2PC overhead.
- Audit `vtgate_vindexes` and VTGate query plan telemetry (`vexplain plan`) in CI to catch accidental full-keyspace scatter queries (`Route` with opcode `Scatter`) before they hit production.
- Use Lookup Vindexes only for low-cardinality point lookups (e.g. `email -> user_id`), and mark `write_only` during VReplication backfill before exposing them to read traffic.\n