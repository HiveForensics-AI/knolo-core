---
name: owasp-crs-paranoia-and-exclusions
description: Roll out BunkerWeb OWASP CRS rules starting at Paranoia Level 1 with narrow path/parameter exclusions.
---
# OWASP CRS Anomaly Thresholds & Surgical False-Positive Exclusions

## Operational Guidance
- Start new applications with USE_MODSECURITY_CRS=yes at Paranoia Level 1 and audit ModSecurity logs before raising paranoia or lowering inbound anomaly thresholds so legitimate JSON/GraphQL payloads are not blocked.
- Author narrow SecRuleUpdateTargetById exclusions scoped to a specific URI path and argument name instead of globally disabling entire SQLi/XSS rule groups.
