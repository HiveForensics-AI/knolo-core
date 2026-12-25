---
name: chaos-gameday-execution-and-remediation
description: Convert Chaos GameDays into permanent reliability gains with clear coordinator/observer roles, alert verification, and tracked fixes.
---
# GameDay Execution & Action-Item Closure

## Operational Discipline
- Assign explicit GameDay roles: Incident Commander (decides abort), Fault Injector (runs scoped fault), and Scribe (logs exact timestamps of fault start, alert fire, mitigation, and recovery).
- Validate observability alongside code resilience: if a real failure degraded user experience without firing an actionable page or dashboard signal, file an observability defect.
- Convert every discovered weakness into a prioritized engineering ticket with a regression test or scheduled re-verification drill.
