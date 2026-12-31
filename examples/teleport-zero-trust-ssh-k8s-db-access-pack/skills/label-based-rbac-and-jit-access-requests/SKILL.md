---
name: label-based-rbac-and-jit-access-requests
description: Scope Teleport SSH, Kubernetes, and database access via dynamic labels and dual-approval JIT workflows.
---
# Dynamic Label RBAC & Just-In-Time Access Requests

## Operational Guidance
- Grant baseline read-only roles by default and route production write or break-glass roles through Teleport Access Requests with explicit max_duration, reviewer thresholds, and Slack/PagerDuty notifications.
- Match hosts, pods, and Postgres/MySQL instances using verified static or cloud-synced labels (env=prod, tier=payments) rather than wildcard hostnames.
