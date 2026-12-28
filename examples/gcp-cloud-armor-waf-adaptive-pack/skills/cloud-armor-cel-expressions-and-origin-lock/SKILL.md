---
name: cloud-armor-cel-expressions-and-origin-lock
description: Keep Cloud Armor policies maintainable in Terraform with spaced rule priorities, clean CEL matches, and private backends that cannot be bypassed directly.
---
# Policy Hygiene & Origin Protection

## IaC & Architecture
- Space Cloud Armor rule priorities by 100s (`1000`, `1100`, `1200`, default `2147483647`) in Terraform so emergency incident blocks can be inserted cleanly at priority `100` without renumbering existing rules.
- Lock Cloud Run services to `--ingress=internal-and-cloud-load-balancing` (and keep GKE backends private behind NEGs) so attackers cannot bypass Cloud Armor by hitting raw `.run.app` URLs or VM external IPs.
- Enable verbose WAF logging selectively (`logLevel: VERBOSE`) during tuning and switch back to `NORMAL` once false positives are resolved to control Cloud Logging ingest costs.
