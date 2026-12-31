---
name: dag-dependencies-and-release-tagging
description: Express explicit --requires dependencies in sqitch.plan and tag production releases cleanly.
---
# Explicit DAG Dependencies & Release Tagging Discipline

## Operational Guidance
- Declare explicit --requires constraints when adding changes (sqitch add add_orders --requires create_users) and tag every production cut with sqitch tag vX.Y.Z so rollback targets remain human-readable.
- Use sqitch rework only for idempotent replaceable objects (views, functions, triggers) while keeping table DDL strictly append-only.
