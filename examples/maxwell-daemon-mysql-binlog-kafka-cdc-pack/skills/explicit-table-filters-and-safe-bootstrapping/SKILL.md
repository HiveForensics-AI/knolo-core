---
name: explicit-table-filters-and-safe-bootstrapping
description: Use Maxwell filter expressions to whitelist CDC tables and run asynchronous bootstrapping without stalling binlog tailing.
---
# Explicit Table Allowlists & Non-Blocking Online Bootstraps

## Operational Guidance
- Start with filter='exclude: *.*, include: prod_db.orders, include: prod_db.invoices' so high-churn temporary or session tables never flood Kafka/Kinesis topics.
- Use Maxwell's async bootstrapper (inserting rows into maxwell.bootstrap with explicit where_clause/chunking) while monitoring producer lag so initial backfills do not delay live binlog events.
