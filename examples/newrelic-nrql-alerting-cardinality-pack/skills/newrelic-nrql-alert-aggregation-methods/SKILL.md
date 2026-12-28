---
name: newrelic-nrql-alert-aggregation-methods
description: Eliminate missed or false New Relic alerts by matching NRQL aggregation methods (Event Flow vs Event Timer) to data frequency and configuring Loss of Signal.
---
# New Relic NRQL Alert Condition Engineering

## Streaming Alert Rules
- Choose the right streaming aggregation method for every `nrql` alert condition: use **Event Flow** for continuous high-frequency telemetry (APM throughput, CPU, error rates) and **Event Timer** for sparse, irregular, or count-of-errors queries (e.g. dead-letter queue hits or batch failures) so a lone error fires reliably without waiting for subsequent events.
- Always configure **Loss of Signal** (`expirationDuration` + `openViolationOnExpiration` or `closeViolationsOnExpiration`) explicitly—`SELECT count(*) FROM Log WHERE level='ERROR'` drops to NULL (not `0`) when errors stop unless you set `fillOption: static (0)` or close on signal loss.
- Avoid `SELECT *` or high-cardinality `FACET` clauses that exceed New Relic's facet limit (5,000 series per condition).
