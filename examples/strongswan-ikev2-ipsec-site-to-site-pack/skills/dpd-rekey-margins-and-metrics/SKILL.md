---
name: dpd-rekey-margins-and-metrics
description: Tune strongSwan dpd_delay, rekey_time jitter, and swanctl --list-sas Prometheus monitoring.
---
# DPD Fast Recovery, Rekey Jitter & Tunnel Telemetry

## Operational Guidance
- Enable dpd_delay=15s, dpd_action=restart, and start_action=trap|start with slightly staggered rekey_time and rand_time margins so child SA rekeys never drop packets or stall behind NAT timeouts.
- Export strongSwan SA states, rekey timestamps, and byte/packet counters via a lightweight VICI Prometheus exporter and alert when any active redundant tunnel drops to 0 established child SAs.
