---
name: typed-classes-and-runtime-constraints
description: Encode invariants directly in Pkl types and constraints (isBetween, matches, non-empty) to stop config bugs.
---
# Pkl Type Constraints & Invariant-Driven Configuration

## Operational Guidance
- Encode domain invariants directly in Pkl schema classes (for example port: UInt16(isBetween(1024, 65535)), timeout: Duration(isPositive), env: "dev"|"staging"|"prod") so misconfigured deployments fail at pkl eval time in CI.
- Structure shared defaults in base Pkl modules and specialize per-environment configs via amends rather than copy-pasting giant YAML files across staging and production.
