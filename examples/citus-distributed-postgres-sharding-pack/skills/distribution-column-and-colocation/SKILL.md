---
name: distribution-column-and-colocation
description: Choose tenant_id or high-cardinality entity keys in Citus so multi-table joins execute locally on one shard.
---
# Citus Distribution Key Design & Co-Located Join Execution

## Operational Guidance
- Pick a high-cardinality tenant_id or organization_id present in every transactional filter as the Citus distribution column so single-tenant queries route to exactly one shard without coordinator fanout.
- Place small lookup tables (countries, plans, feature flags) in create_reference_table so Citus replicates them to every worker node and joins them locally with distributed shards.
