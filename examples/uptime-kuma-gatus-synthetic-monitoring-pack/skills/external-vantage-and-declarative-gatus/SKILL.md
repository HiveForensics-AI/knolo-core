---
name: external-vantage-and-declarative-gatus
description: Run Gatus/Uptime Kuma outside the monitored cluster/region with GitOps-managed YAML endpoint assertions.
---
# Out-of-Band Vantage Placement & Declarative Gatus Conditions

## Operational Guidance
- Host Gatus or Uptime Kuma in a separate cloud region or independent provider outside your primary production VPC so a regional network or Kubernetes outage never blinds your alerting system simultaneously.
- Author declarative Gatus YAML conditions asserting HTTP status, JSON body fields, p95 response time, and [CERTIFICATE_EXPIRATION] > 336h (14 days) in Git so every new service PR adds synthetic monitoring automatically.
