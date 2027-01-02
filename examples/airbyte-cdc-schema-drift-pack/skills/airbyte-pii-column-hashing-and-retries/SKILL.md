---
name: airbyte-pii-column-hashing-and-retries
description: Keep raw sensitive fields out of analytics warehouses by excluding/hashing PII at ingest and landing ELT streams in isolated raw schemas.
---
# PII Minimization & Warehouse Isolation

## Governance & Operations
- Exclude or hash sensitive columns (`password_hash`, `ssn`, `access_token`, raw credit card metadata) at the Airbyte/Fivetran connector selection stage before data ever enters the analytics warehouse.
- Land all raw ELT tables into a dedicated `raw_<source>` schema (read-only for BI users, writable only by the ELT role) and perform all cleaning, type casting, and business logic downstream in version-controlled dbt models.
- Alert on consecutive sync failures (`>= 2`) and rising sync duration trends before downstream freshness SLOs breach.
