---
name: rego-testing-and-signed-policy-bundles
description: Prevent policy bugs or tampered bundles from locking out production.
---
# Signed OPA Bundles & Deterministic Rego Test Suites

## Operational Guidance
- Gate every Rego policy change in CI with opa test --coverage and opa check --strict, then publish cryptographically signed bundles verified by OPA agents before activation.
- Enable OPA decision logging with sensitive field masking so every allow/deny outcome is auditable.
