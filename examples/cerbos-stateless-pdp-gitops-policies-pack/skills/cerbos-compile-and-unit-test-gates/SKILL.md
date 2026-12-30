---
name: cerbos-compile-and-unit-test-gates
description: Gate every Cerbos policy PR with cerbos compile --tests and strict JSON schema input validation.
---
# Mandatory Policy Unit Testing & Input Schema Enforcement

## Operational Guidance
- Require cerbos compile policies/ (which compiles policies and runs every *_test.yaml matrix of principals, resources, actions, and expected EFFECT_ALLOW/EFFECT_DENY) in CI before syncing policy repos to production PDPs.
- Attach JSON Schemas to Cerbos resource policies with schema.enforcement=reject so malformed principal or resource attributes fail closed instead of silently skipping a DENY condition.
