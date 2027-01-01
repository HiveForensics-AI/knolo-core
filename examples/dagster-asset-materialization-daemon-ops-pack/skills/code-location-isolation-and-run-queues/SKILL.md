---
name: code-location-isolation-and-run-queues
description: Upgrade pipeline code independently without restarting the Dagster control plane.
---
# gRPC Code Location Isolation & QueuedRunCoordinator Limits

## Operational Guidance
- Deploy each team Dagster repository as an isolated gRPC user-code deployment so Python dependency upgrades never destabilize the webserver or dagster-daemon.
- Configure QueuedRunCoordinator with max_concurrent_runs and tag_concurrency_limits to protect warehouse compute from backfill stampedes.
