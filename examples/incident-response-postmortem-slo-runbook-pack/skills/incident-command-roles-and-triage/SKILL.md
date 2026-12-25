---
name: incident-command-roles-and-triage
description: Run structured SEV1/SEV2 incident rooms prioritizing customer mitigation over premature root-cause debugging.
---
# Incident Commander (IC), Comms Lead & Mitigation-First Triage

## Mitigation Before Investigation
- Separate the Incident Commander (coordination, decisions, handoffs), Operations Lead (hands-on-keyboard mitigation), and Communications Lead (status page + stakeholder updates every 15-30 min) on every SEV1/SEV2.
- Default to fast reversible mitigation first (rollback recent release, flip kill-switch feature flag, drain unhealthy region, raise rate limits) and capture heap/thread/trace snapshots before restarting failing pods.
