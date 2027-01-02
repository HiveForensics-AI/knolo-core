---
name: route53-ttl-cutovers-and-alias-records
description: Execute zero-downtime DNS migrations in AWS Route 53 using free Alias records, 48-hour pre-cutover TTL lowering, and clean private hosted zone associations.
---
# Zero-Downtime Cutovers & Record Hygiene

## DNS Standards
- Always prefer Route 53 **Alias** records over CNAMEs for AWS targets (ALB, CloudFront, S3, API Gateway): Alias records work at the zone apex (`example.com`) and incur zero Route 53 query charges.
- Before any planned IP/load-balancer migration, lower the record `TTL` from `3600s` down to `60s` at least **1x–2x the old TTL** in advance so stale recursive caches expire before cutover, then raise TTL back after stabilization.
- Keep Private Hosted Zones cleanly separated from Public Hosted Zones (or mirror required external records deliberately) to avoid split-horizon resolution surprises.
