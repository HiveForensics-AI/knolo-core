---
name: scoped-rule-exclusions-and-body-caps
description: Author narrow path/argument Coraza SecRuleUpdateTargetById exclusions and bound request body inspection.
---
# Narrow Rule Exclusions & Request-Body Memory Guardrails

## Operational Guidance
- Use scoped SecRuleUpdateTargetById or ctl:ruleRemoveTargetById matched to exact URL paths and parameter names instead of globally disabling SQLi/XSS CRS rule IDs across the entire API.
- Set conservative SecRequestBodyLimit and SecRequestBodyNoFilesLimit values (with SecRequestBodyLimitAction Reject or ProcessPartial matched to endpoint risk) so giant uploads do not exhaust Envoy proxy-wasm memory.
