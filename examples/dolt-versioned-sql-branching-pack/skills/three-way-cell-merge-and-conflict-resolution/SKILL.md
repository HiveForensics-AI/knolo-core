---
name: three-way-cell-merge-and-conflict-resolution
description: Resolve Dolt schema and row conflicts deterministically using dolt_conflicts tables and dolt_conflicts_resolve.
---
# Deterministic Cell-Level Merge Conflict Handling

## Operational Guidance
- Keep primary keys stable and avoid parallel incompatible DDL changes across branches; when data conflicts occur, inspect dolt_conflicts_<table> and resolve explicitly via CALL dolt_conflicts_resolve('--ours'|'--theirs', '<table>').
- Enable dolt_allow_commit_conflicts=0 on production branches so unresolved merge conflicts never silently commit partial rows into downstream reporting tables.
