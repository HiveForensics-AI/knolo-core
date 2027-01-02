---
name: agent-spend-circuit-breaker
description: Operational spend ceilings, identical-call loop abort thresholds, and Knolo receipt triggers derived from upstream FinOps invariants.
---

# Agent Spend Circuit Breaker Policy

This derived operational policy cites the upstream LLM token-economics and
budgeting invariants to enforce fail-closed spend limits on autonomous runs.

## Hard Per-Run and Per-Session Caps

- Enforce explicit `max_usd_per_run`, `max_total_tokens_per_run`, and
  `max_turns_per_run` limits outside the LLM prompt (in the host orchestrator).
- Emit a warning event at 70% of budget, compact context immediately per the
  upstream multi-turn budgeting threshold, and halt fail-closed at 100%.
- Never allow an agent to raise its own budget ceiling through tool arguments.

## Runaway Loop Detection

- Hash `(tool_name, canonical_arguments)` on every tool invocation.
- Trip the circuit breaker immediately if the same tool-and-argument signature
  executes 3 times consecutively without a state change, or if consecutive turns
  consume more than 30% of the remaining dollar budget with zero progress on
  deterministic checks.
- Verify prompt-cache hit ratio after turn 2; if cache read tokens stay at zero
  on a multi-turn session with a static prefix above threshold, flag a volatile
  prefix invalidation defect.

## Auditable Incident Evidence

When a circuit breaker trips, export a redacted portable Knolo query receipt
bundle (`knolo receipt export --redact`) and verify it locally against the
pinned policy image (`knolo receipt verify` and `knolo receipt cite`) so post-run
review records exactly which budget policy text was mounted. A receipt checks
integrity against the pin and does not prove downstream billing accuracy.
