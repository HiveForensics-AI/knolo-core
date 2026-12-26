---
name: model-tier-routing-matrix
description: Deterministic three-tier model routing rules, structured-output fallback criteria, and latency-SLA constraints.
---

# Model Tier Routing Matrix

Routing every agent sub-task to the largest reasoning model inflates cost by
5x to 20x without improving accuracy on mechanical steps.

## Three-Tier Assignment Criteria

- **Tier 1 (Fast / Low-Cost Extraction):** Classification, schema normalization,
  log filtering, entity extraction, and single-file boilerplate transforms.
  Target P95 time-to-first-token under 1.5 seconds.
- **Tier 2 (Balanced Synthesis & Tool Orchestration):** Multi-file edits, unit
  test generation, routine debugging, and structured summarization with 2 to 6
  tool calls.
- **Tier 3 (Frontier Reasoning & Verification):** Architecture trade-offs,
  subtle concurrency/security root-cause analysis, and final verification after
  a Tier 2 attempt fails a deterministic check.

## Deterministic Escalation and De-Escalation

- Start mechanical extraction or classification steps at Tier 1 and escalate to
  Tier 2 only when schema validation or deterministic unit tests fail.
- Never escalate automatically in an unbounded loop; allow at most one tier jump
  per failing step before halting with a structured failure report.
- When a structured-output (`json_schema`) request fails schema validation twice
  on a provider, fail over to an equivalent-tier model that supports strict
  constrained decoding rather than relaxing downstream schema assertions.
