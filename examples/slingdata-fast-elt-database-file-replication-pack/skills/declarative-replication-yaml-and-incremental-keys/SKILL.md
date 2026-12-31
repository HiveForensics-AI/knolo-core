---
name: declarative-replication-yaml-and-incremental-keys
description: Use Sling replication.yaml with explicit primary_key and update_key columns for idempotent incremental syncs.
---
# Declarative Replication YAML & Incremental Watermarks

## Operational Guidance
- Version multi-table syncs in replication.yaml using mode: incremental with explicit primary_key and monotonic update_key columns so Sling merges only changed rows without full-table reloads.
- Run sling run -r replication.yaml --dry-run (or --debug on a small limit) before promoting new stream definitions to catch SQL dialect or primary-key mismatches early.
