---
name: hibernate-dto-projections-and-batching
description: Slash Hibernate heap and dirty-checking CPU on read endpoints with DTO projections and enable JDBC batching with SEQUENCE IDs.
---
# Read Projections & Write Batching

## Performance Tuning
- Use interface/record DTO projections with `@Transactional(readOnly = true)` for read-only list endpoints so Hibernate skips PersistenceContext snapshots and dirty-checking.
- Use `GenerationType.SEQUENCE` (with `allocationSize = 50` and pooled optimizer) instead of `GenerationType.IDENTITY`—`IDENTITY` silently disables JDBC insert batching (`hibernate.jdbc.batch_size`) in PostgreSQL/Oracle.
- Enable `hibernate.order_inserts=true`, `hibernate.order_updates=true`, and `reWriteBatchedInserts=true` (PostgreSQL driver) for high-volume bulk writes.
