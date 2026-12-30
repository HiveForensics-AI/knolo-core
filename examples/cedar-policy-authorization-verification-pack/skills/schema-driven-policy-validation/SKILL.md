---
name: schema-driven-policy-validation
description: Validate every Cedar policy against a strict Cedar Schema in CI to eliminate typos, missing attributes, and type errors.
---
# Strict Cedar Schema Validation & CI Policy Testing

## Operational Guidance
- Define every principal, action, resource entity type, and context attribute in a canonical `.cedarschema` file and run `cedar validate --schema` in CI so misspelled attribute names or invalid entity relationships fail before deployment.
- Pair schema validation with negative-case unit tests asserting both expected `Allow` decisions and `Deny` decisions for cross-tenant resources, missing context flags, and expired sessions.
