---
name: openfeature-testing-and-audit-trails
description: Catch hidden regressions by testing both true and false flag branches in CI, auditing production flag toggles, and keeping schema changes decoupled.
---
# Testing & Production Toggle Hygiene

## Quality & Security
- Cover both `flag=false` (control) and `flag=true` (treatment) branches in automated unit/integration tests using OpenFeature's `InMemoryProvider`.
- Never gate destructive schema migrations directly behind a toggleable runtime flag—make database schemas dual-compatible first (expand-and-contract) so flipping a kill-switch back to `false` never crashes against new rows.
- Require two-person approval and audit logging (shipped to Slack/Datadog annotations) for production flag changes on billing, auth, or rate-limit paths.
