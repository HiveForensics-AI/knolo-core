---
name: branch-isolated-etl-and-diff-gates
description: Run ETL pipelines on isolated Dolt branches and gate merges to main using dolt_diff quality assertions.
---
# Branch-Isolated Data Pipelines & SQL Diff Quality Gates

## Operational Guidance
- Point automated ingestion jobs at a dedicated branch (CALL dolt_checkout('-b', 'ingest-batch')) and validate row-count deltas and null rates via dolt_diff_<table> queries before merging into main.
- Commit logical datasets with explicit dolt_commit messages and author metadata so every production query can audit exact historical state via AS OF commit-hash syntax.
