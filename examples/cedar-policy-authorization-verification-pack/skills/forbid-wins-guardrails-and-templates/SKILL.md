---
name: forbid-wins-guardrails-and-templates
description: Combine Cedar policy templates for tenant RBAC with immutable global forbid policies for security invariants.
---
# Forbid-Wins Security Invariants & Linked Policy Templates

## Operational Guidance
- Encode non-negotiable security boundaries (suspended accounts, cross-tenant `principal.org != resource.org`, unverified MFA on destructive actions) as top-level `forbid` statements, because Cedar guarantees `forbid` always overrides any `permit`.
- Use Cedar policy templates (`?principal`, `?resource` slots) linked at runtime instead of string-interpolating user input into raw Cedar syntax, completely eliminating policy-injection bugs.
