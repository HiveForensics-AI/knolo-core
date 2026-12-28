---
name: planetscale-deploy-requests-and-reverts
description: Ship zero-downtime MySQL schema changes on PlanetScale using protected main branches, non-blocking Deploy Requests, and reversible schema reverts.
---
# PlanetScale Non-Blocking Schema Workflows

## Schema Discipline
- Enable **Safe Migrations** on the production `main` branch in `planetscale` so direct `ALTER TABLE` / `DROP TABLE` DDL is blocked and all schema edits flow through reviewed **Deploy Requests** executed online by Vitess VReplication without table locks.
- Keep Deploy Requests small, additive, and backward-compatible (expand-and-contract) so PlanetScale's **Schema Revert** can safely undo a bad migration without losing newly written rows.
- Require mandatory `PRIMARY KEY`s on every table and avoid giant single-DR refactors that combine column drops with high-write backfills.
