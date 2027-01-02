---
name: provider-failover-runbook
description: Deterministic multi-provider failover ladder, side-effect freeze rules, and post-incident receipt verification derived from upstream rate-limit semantics.
---

# Provider Failover Runbook

This derived operational runbook cites the upstream provider rate-limit
semantics and model-tier routing matrix to handle gateway outages without
silent cost spikes or duplicate tool side effects.

## Deterministic Failover Ladder

1. **Primary Endpoint Retry:** On HTTP 529 or 503, execute up to 2 full-jitter
   retries; on HTTP 429, honor bounded `Retry-After` only if wait time fits
   within the caller's remaining latency SLA.
2. **Same-Tier Secondary Provider:** If the primary endpoint still fails or
   exceeds SLA, route to a pre-approved equivalent-tier model on a secondary
   provider (never silently jump from Tier 1 to Tier 3 without budget headroom).
3. **Degraded Safe Halt:** If all configured providers fail or remaining spend
   budget drops below the minimum completion estimate, return a structured
   partial status with exact checkpoint state instead of retrying indefinitely.

## Side-Effect Freeze During Failover

- Freeze all state-mutating tools (`git push`, outbound email, webhook POST,
  payment calls) while switching providers mid-turn until idempotency state is
  confirmed.
- Re-validate structured JSON outputs against strict local schemas after any
  provider switch.

## Post-Incident Composition & Receipt Check

Confirm the derived runbook image still verifies against the cited upstream
economics pack (`knolo compose verify` and `knolo attest verify`) and attach
the redacted `knolo-verified-answer-v1` citation (`knolo receipt cite`) to the
incident ticket. A receipt proves integrity against the pinned image, not root
cause certainty.
