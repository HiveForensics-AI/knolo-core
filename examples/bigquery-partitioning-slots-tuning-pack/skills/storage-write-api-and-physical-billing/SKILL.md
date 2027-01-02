---
name: storage-write-api-and-physical-billing
description: Stream efficiently with the BigQuery Storage Write API and evaluate physical storage billing trade-offs.
---
# Storage Write API Ingestion & Physical vs Logical Storage Billing

## Ingestion & Storage Economics
- Prefer the BigQuery Storage Write API (default or committed stream) over legacy `tabledata.insertAll` streaming inserts for higher throughput, lower cost, and exactly-once offset semantics.
- Compare compressed physical bytes (including Time Travel + Fail-safe) against logical bytes per dataset before switching to physical storage billing, especially on high-DML tables.
