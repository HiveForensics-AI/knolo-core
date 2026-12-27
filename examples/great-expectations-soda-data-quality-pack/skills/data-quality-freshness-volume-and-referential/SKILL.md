---
name: data-quality-freshness-volume-and-referential
description: Catch silent zero-row loads and broken joins early with automated freshness checks, historical volume bounds, and referential integrity assertions.
---
# Core Data Quality Check Taxonomy

## Essential Checks
- Cover all five pillars on Tier-1 warehouse tables: (1) **Freshness** (`max(event_ts)` within SLA), (2) **Volume** (row count within expected seasonal band, catching silent 0-row loads), (3) **Schema** (exact required columns & data types), (4) **Completeness/Validity** (`not_null`, enum sets, numeric ranges), and (5) **Referential/Reconciliation** (revenue totals match source ledger within `0.01`).
- Push checks down to SQL inside the warehouse (SodaCL / Great Expectations SQLAlchemy engine) rather than pulling millions of rows into Python worker RAM.
- Filter checks to the newly loaded partition (`WHERE dt = '{{ ds }}'`) so validation queries stay fast and cheap on multi-terabyte tables.
