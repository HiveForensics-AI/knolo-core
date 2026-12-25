---
name: cicd-feature-flag-hygiene
description: Preventing combinatorial flag debt with owner/expiry metadata, default-safe fallbacks, and tested operational kill switches.
---

# Feature Flag Ownership, Expiry Budgets & Kill-Switch Testing

## Controlling Flag Sprawl
- Distinguish short-lived release flags (strict owner + 30-day removal ticket) from long-lived operational kill switches; never leave dead branches accumulating in core request paths.
- Always evaluate flags against deterministic local fallbacks when the flag control plane is unreachable so a flag-service outage cannot take down production.
