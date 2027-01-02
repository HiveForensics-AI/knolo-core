# RocksDB State Backend, TTL & Operator UID Discipline

## Protecting Long-Lived Stream State
- Assign explicit deterministic `.uid("enrich-orders-v1")` on every stateful operator; relying on auto-generated topology hashes makes savepoint restores fail after adding or reordering operators.
- Always configure `StateTtlConfig` with `cleanupInRocksdbCompactFilter` on keyed state so unbounded user/session maps never exhaust local NVMe disks.
- Enable incremental RocksDB checkpoints (`state.backend.incremental: true`) and size `taskmanager.memory.managed.fraction` explicitly so RocksDB block cache and write buffers stay inside container cgroup limits.\n