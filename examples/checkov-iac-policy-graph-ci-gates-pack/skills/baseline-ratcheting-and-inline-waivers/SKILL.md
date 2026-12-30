---
name: baseline-ratcheting-and-inline-waivers
description: Adopt Checkov cleanly on legacy repos using --create-baseline and time-bounded inline skip justifications.
---
# Baseline Ratcheting & Auditable Inline Waiver Governance

## Operational Guidance
- Generate a version-controlled .checkov.baseline on legacy repositories so Checkov blocks every net-new misconfiguration immediately without halting feature delivery while teams burn down legacy debt.
- Require every inline # checkov:skip=CKV_...: justification comment to include an expiration date or ticket reference and disallow broad --skip-check flags in CI workflows.
