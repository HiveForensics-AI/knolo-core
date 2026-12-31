---
name: dedicated-queue-database-and-skip-locked
description: Isolate Solid Queue tables into a dedicated queue database to protect primary OLTP connection pools and IOPS.
---
# Dedicated Queue Database & SKIP LOCKED Concurrency

## Operational Guidance
- Configure Solid Queue with connects_to database: { writing: :queue } on its own PostgreSQL/MySQL database in production so heavy job polling and vacuum churn never compete with user-facing OLTP transactions.
- Ensure queue database connection pool size comfortably exceeds worker threads + dispatcher + supervisor heartbeat threads to avoid pool exhaustion under burst loads.
