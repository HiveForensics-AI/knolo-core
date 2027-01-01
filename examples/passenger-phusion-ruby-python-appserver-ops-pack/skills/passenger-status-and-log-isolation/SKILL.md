---
name: passenger-status-and-log-isolation
description: Diagnose stuck workers and enforce per-app OS user sandboxing.
---
# passenger-status Live Inspection & Process Isolation

## Operational Guidance
- Run passenger-status --show=requests and passenger-memory-stats during latency incidents to identify hung DB queries or slow external HTTP calls.
- Enable passenger_user_switching with dedicated unprivileged app users and keep Passenger temp/socket directories on private 0700 paths.
