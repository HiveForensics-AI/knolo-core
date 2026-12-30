---
name: opl-namespace-modeling-and-tests
description: Define Ory Keto namespaces cleanly in Ory Permission Language (OPL) with bounded recursive subject sets.
---
# Ory Permission Language (OPL) Modeling & Cycle Safety

## Operational Guidance
- Express resource hierarchies and inherited permissions in version-controlled Ory Permission Language (OPL) files and cap check max-depth explicitly so deeply nested groups cannot cause runaway graph recursion.
- Run automated relation-tuple integration tests against ephemeral Keto instances in CI verifying both positive allows and negative denials across role changes and group removals.
