---
name: external-dns-policy-and-domain-filters
description: Bound ExternalDNS blast radius by restricting domain/zone filters, scoping IAM to target hosted zones, and rolling out new clusters with upsert-only first.
---
# Blast-Radius & Deletion Guardrails

## Policy Controls
- Always set narrow `--domain-filter=apps.example.com` and `--zone-id-filter=<zone-id>` (plus matching narrow IAM `route53:ChangeResourceRecordSets` conditions) so ExternalDNS can never touch apex MX/TXT/SPF/DMARC or corporate root records.
- Start new clusters or major upgrades with `--policy=upsert-only` (and `--dry-run` on initial rollout) before switching to `--policy=sync` so a misconfigured label filter cannot wipe live DNS entries.
- Use `--annotation-filter` or `--label-filter` to opt Ingresses/HTTPRoutes into public DNS explicitly rather than exposing every internal Service automatically.
