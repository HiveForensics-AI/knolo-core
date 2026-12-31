---
name: surgical-rule-exclusions-before-and-after-crs
description: Apply targeted REQUEST-900/999 rule exclusions scoped to exact URI paths and argument names.
---
# Surgical Pre-CRS & Post-CRS Exclusion Hygiene

## Operational Guidance
- Place runtime ctl:ruleRemoveTargetById exclusions in REQUEST-900-EXCLUSION-RULES-BEFORE-CRS.conf and static SecRuleUpdateTargetById exclusions in RESPONSE-999-EXCLUSION-RULES-AFTER-CRS.conf, always scoping to a single path and parameter.
- Enable JSON and XML body processors only for matching Content-Type headers and verify that GraphQL or rich-text endpoints receive parameter-specific exclusions instead of turning off SQLi/XSS globally.
