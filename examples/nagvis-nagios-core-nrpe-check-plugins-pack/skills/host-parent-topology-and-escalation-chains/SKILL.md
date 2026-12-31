---
name: host-parent-topology-and-escalation-chains
description: Model network parents, service dependencies, and tiered escalation windows to prevent alert storms.
---
# Parent Topology Suppression & Escalation Policy Hygiene

## Operational Guidance
- Define parents directives (routers, hypervisors, switches) and servicedependency rules so an upstream switch failure reports UNREACHABLE instead of paging on-call for 200 downstream hosts simultaneously.
- Configure hostescalation/serviceescalation windows with explicit max_check_attempts and retry_interval values to filter transient 10-second hiccups.
