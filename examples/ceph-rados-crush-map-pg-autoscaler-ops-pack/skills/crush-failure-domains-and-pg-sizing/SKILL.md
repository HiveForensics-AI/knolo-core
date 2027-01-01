---
name: crush-failure-domains-and-pg-sizing
description: Prevent data loss during rack failures and stop PG flapping storms.
---
# CRUSH Host/Rack Failure Domains & PG Autoscaler Guardrails

## Operational Guidance
- Set Ceph pool size=3, min_size=2 with CRUSH failure domains at host or rack level, and keep pg_autoscale_mode on warn during major hardware expansions before switching back to on.
- Monitor nearfull (85%) and backfillfull (90%) ratios early so OSD fullness never halts cluster writes.
