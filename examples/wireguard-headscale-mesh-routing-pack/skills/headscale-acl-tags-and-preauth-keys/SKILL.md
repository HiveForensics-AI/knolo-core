---
name: headscale-acl-tags-and-preauth-keys
description: Enforce tag-based Headscale HuJSON ACLs and single-use expiring pre-auth keys for headless server fleets.
---
# Headscale Tag-Based ACLs & Ephemeral Node Enrollment

## Operational Guidance
- Enroll servers with `--ephemeral` and short-lived `--expiration 1h` tagged pre-auth keys (`tag:ci-runner`, `tag:db-client`) instead of personal user logins so terminated VMs disappear from the tailnet automatically.
- Write deny-by-default HuJSON policy rules binding explicit `src` tags to `dst` ports (`tag:app:443`, `tag:db:5432`) and require `autoApprovers` only for specific verified subnet CIDRs rather than global `0.0.0.0/0` exit routes.
