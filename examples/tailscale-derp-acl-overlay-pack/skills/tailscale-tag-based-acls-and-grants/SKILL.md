---
name: tailscale-tag-based-acls-and-grants
description: Eliminate over-privileged default allow-all rules in Tailscale using tag-owned server identities, explicit grants, and HuJSON ACL unit tests.
---
# Tailscale Tag Identity & Least-Privilege Policy Testing

## Zero-Trust Policy Design
- Replace the default `*:*` allow-all rule in `tailscale` immediately with explicit `grants` scoped by identity groups (`group:sre`) and non-human server tags (`tag:prod-db`), so servers never inherit a human engineer's personal permissions.
- Add `tests` blocks inside the HuJSON policy file asserting both allowed paths and denied lateral-movement paths (e.g. `tag:staging` cannot reach `tag:prod-db:5432`), and enforce policy updates via GitOps PRs.
- Enable `check` mode on Tailscale SSH rules for production hosts to require fresh SSO re-authentication.
