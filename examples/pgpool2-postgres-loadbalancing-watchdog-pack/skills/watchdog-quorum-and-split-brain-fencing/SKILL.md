---
name: watchdog-quorum-and-split-brain-fencing
description: Run an odd number of Pgpool-II nodes with Watchdog quorum enabled so network flaps never trigger split-brain failovers.
---
# Pgpool-II Watchdog Quorum & Split-Brain Failover Fencing

## Operational Guidance
- Deploy 3 Pgpool-II nodes with use_watchdog=on, failover_when_quorum_exists=on, and failover_require_consensus=on so a single isolated Pgpool node cannot falsely promote a standby.
- Configure follow_primary_command and fenced health_check_max_retries/health_check_retry_delay values so transient network blips do not initiate unnecessary primary promotions.
