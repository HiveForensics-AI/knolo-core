---
name: oxidized-config-versioning-and-syslog-alerts
description: Pair LibreNMS with Oxidized Git config backups and threshold alert rules for BGP flaps and optics degradation.
---
# Oxidized Network Config Archiving & Actionable Alert Rules

## Operational Guidance
- Integrate Oxidized with LibreNMS so router and switch running configurations are pulled automatically into a private Git repository on change, providing instant diff history during incidents.
- Define targeted alert rules for BGP session state transitions, optical transceiver Rx power drops, and interface error-rate spikes with explicit delay/recovery windows.
