---
name: aws-waf-count-mode-and-managed-rules
description: Avoid blocking legitimate users when enabling AWS WAF Managed Rules by deploying in Count mode first, inspecting logs, and scoping rule-level exclusions.
---
# AWS WAF Safe Rollouts & Managed Rule Tuning

## Rollout Standards
- Never switch a new AWS `waf` Managed Rule Group (`AWSManagedRulesCommonRuleSet`, `AWSManagedRulesSQLiRuleSet`) straight to `Block` in production—deploy in **`Count`** mode for 3–7 days, inspect sampled/logged matches, and override false-positive sub-rules (such as `SizeRestrictions_BODY` on file-upload paths or `CrossSiteScripting_BODY` on rich-text editors) with narrow **Scope-Down Statements** rather than disabling the whole rule globally.
- Remember AWS WAF inspects only the first `8–64 KB` of request bodies (configurable up to 64 KB on CloudFront/ALB) and cannot replace parameterized SQL or backend auth validation.
- Order explicit IP allowlists and critical path exceptions cleanly via `Priority` integers.
