---
name: deterministic-fractional-rollouts-and-targeting
description: Author flagd JSON Logic targeting rules and deterministic bucketing keys for consistent user rollouts.
---
# Deterministic Bucketing Keys & Schema-Validated Flag Rules

## Operational Guidance
- Pass a stable targetingKey (userId or tenantId) in every OpenFeature EvaluationContext so flagd fractional rules bucket the same user into the exact same variant deterministically across backend and frontend services.
- Validate every flagd JSON flag definition file against the official flagd JSON Schema in CI before pushing updates to ConfigMaps, S3, or sync servers so broken targeting expressions never ship.
