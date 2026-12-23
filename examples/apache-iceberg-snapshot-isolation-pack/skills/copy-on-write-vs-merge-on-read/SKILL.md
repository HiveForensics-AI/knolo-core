# Copy-on-Write (CoW) vs Merge-on-Read (MoR) Delete Semantics

Choosing between CoW and MoR determines whether `UPDATE`/`DELETE`/`MERGE` workloads pay cost at write time or compound read latency across uncompacted delete files.

## Operational trade-offs

- **Copy-on-Write (CoW)** (default for batch ETL): rewrites every touched Parquet data file cleanly on write; delivers zero read-time merge overhead and simplest downstream query plans, but incurs high write amplification for frequent streaming upserts/CDC!
- **Merge-on-Read (MoR)** (Iceberg Format v2+): writes lightweight **positional delete files** (`(file_path, pos)`) or **equality delete files** (`(key_cols)` scoped by sequence number) at commit time so streaming CDC commits finish in seconds.
- **Hidden MoR failure mode**: accumulating thousands of uncompacted equality delete files forces EVERY reader to load and join those delete files against every older data file! Always schedule frequent `rewrite_data_files` + `rewrite_position_delete_files` compaction jobs on MoR tables and track delete-file counts in table metrics.
