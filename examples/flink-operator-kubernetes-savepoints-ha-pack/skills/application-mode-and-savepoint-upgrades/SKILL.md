---
name: application-mode-and-savepoint-upgrades
description: Run FlinkDeployment in Application Mode with upgradeMode: savepoint for zero-state-loss rolling updates.
---
# Flink Operator Savepoint Upgrades & Application-Mode Isolation

## Operational Guidance
- Deploy streaming jobs via flink-operator FlinkDeployment CRDs in dedicated Application Mode with job.upgradeMode: savepoint (never stateless on stateful pipelines) so code or parallelism upgrades drain cleanly and restore exact operator state.
- Assign deterministic uid() values to every stateful Flink operator in code so DAG refactors match historical savepoint state unambiguously instead of failing restore.
