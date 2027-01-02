---
name: sqlalchemy-2-core-bulk-and-n-plus-one
description: Achieve 10x write throughput and eliminate N+1 queries in SQLAlchemy 2.0 using Core bulk inserts/upserts, selectinload/joinedload, and short request-scoped sessions.
---
# SQLAlchemy 2.0 Bulk Writes & Query Performance

## Performance Standards
- For bulk ingestion (thousands of rows), use SQLAlchemy 2.0 bulk insert/upsert (`session.execute(insert(Model), rows)` or dialect `pg_insert(...).on_conflict_do_update(...)`) in chunks of 500–2,000 rows rather than individual `session.add()` + `flush()` loops.
- Prevent N+1 queries with explicit loader options (`selectinload` for 1:N collections, `joinedload` for N:1 foreign keys) and set `lazy="raise"` on models in strict services so accidental lazy loads fail loudly in tests.
- Keep `Session` lifecycles short and per-request/per-unit-of-work (`with Session(engine) as session:`)—never share one `Session` across threads or hold it across slow external HTTP calls.
