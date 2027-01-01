---
name: alua-prio-and-no-path-retry-policies
description: Route SAN I/O over optimal storage-controller paths and avoid indefinite kernel hang states.
---
# ALUA Path Prioritizers & no_path_retry Guardrails

## Operational Guidance
- Configure path_grouping_policy group_by_prio with prio alua and hardware_handler 1 alua for modern active/optimized SAN arrays.
- Set bounded no_path_retry (e.g., 5-15 retries) instead of infinite queue when running clustered filesystems or Pacemaker fencing so lost storage fails over cleanly.
