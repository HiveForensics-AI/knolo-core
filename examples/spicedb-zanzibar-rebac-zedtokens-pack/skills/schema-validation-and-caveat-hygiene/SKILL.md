---
name: schema-validation-and-caveat-hygiene
description: Test SpiceDB authorization schemas with zed validate assertion suites and keep caveats shallow and bounded.
---
# Declarative Schema Unit Tests & Caveat Performance Hygiene

## Operational Guidance
- Maintain a versioned YAML validation file of assertions (assertTrue / assertFalse) and expected_relations executed via zed validate in CI on every schema PR so accidental permission leaks fail before deploy.
- Keep SpiceDB caveats (CEL expressions for IP ranges, expiry timestamps, or attribute checks) simple and non-recursive, preferring explicit graph relationships for structural hierarchy checks.
