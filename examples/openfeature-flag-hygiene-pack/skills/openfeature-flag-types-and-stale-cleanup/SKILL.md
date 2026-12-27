---
name: openfeature-flag-types-and-stale-cleanup
description: Prevent exponential boolean technical debt by classifying release vs operational flags, attaching owners/expiry dates, and removing 100%-rolled-out flags.
---
# Flag Lifecycle & Technical-Debt Prevention

## Governance Rules
- Classify every flag explicitly at creation: **Release flags** (short-lived, must be deleted within 14–30 days after 100% rollout), **Experiment flags** (tied to an A/B end date), and **Ops kill-switches / Entitlements** (permanent, documented in runbooks).
- Attach an owner team and expiration date to every release flag; track stale flags (`100% on` or `0% off` for >30 days) and open automated cleanup tickets.
- Never nest more than two flags in one code path or reuse an old retired flag key for an unrelated feature.
