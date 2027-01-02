---
name: cloud-armor-preview-mode-and-sensitivity
description: Roll out Google Cloud Armor OWASP WAF rules without breaking customer traffic by starting in preview=true mode and tuning sensitivity levels with narrow exclusions.
---
# Google Cloud Armor Safe WAF Rollouts

## Tuning Discipline
- Deploy every new `cloud-armor` security policy rule (`evaluatePreconfiguredWaf('sqli-v33-stable', {'sensitivity': 1})`, `xss-v33-stable`, `rce-v33-stable`) with `preview = true` first, inspect Cloud Logging `enforcedSecurityPolicy` vs `previewSecurityPolicy` hits for 3–7 days, and exclude specific noisy sub-signatures via `opt_out_rule_ids` or `excludeRequestField` rather than disabling the entire rule group.
- Start at `sensitivity: 1` (lowest false positives) on rich-text/GraphQL APIs and step up to `2`–`3` selectively on sensitive auth/admin paths.
- Attach security policies to **every** external Backend Service behind Global External Application Load Balancers (including default catch-all backends).
