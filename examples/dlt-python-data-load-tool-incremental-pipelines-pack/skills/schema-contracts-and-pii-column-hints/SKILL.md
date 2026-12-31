---
name: schema-contracts-and-pii-column-hints
description: Enforce dlt schema_contract policies (evolve/freeze/discard_value) to catch breaking upstream API drift.
---
# Schema Evolution Contracts & Data-Type Guardrails

## Operational Guidance
- Declare explicit schema_contract rules (e.g., columns='evolve', data_type='freeze') on critical finance or billing tables so unexpected string-in-integer upstream API bugs raise alerts instead of spawning variant columns silently.
- Use dlt.resource(columns=...) hints for nullable/decimal precision and apply row-level PII hashing/dropping inside resource transformers before staging Parquet/JSONL files.
