---
name: apply-rules-and-flapping-downtime-hygiene
description: Use Icinga 2 Apply Rules with host.vars tags, flapping detection, and scheduled downtimes to curb alert storms.
---
# Tag-Driven Apply Rules & Alert Fatigue Prevention

## Operational Guidance
- Attach checks and notifications via declarative Apply Rules matching host.vars roles and environments rather than per-host manual definitions.
- Configure parent host dependencies (Dependency objects) and scheduled maintenance downtimes via the Icinga 2 REST API during deployments so switch or hypervisor reboots suppress cascading child alerts.
