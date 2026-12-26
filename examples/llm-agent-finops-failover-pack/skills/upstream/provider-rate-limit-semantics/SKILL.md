---
name: provider-rate-limit-semantics
description: HTTP 429 vs 529 vs 503 handling, Retry-After and rate-limit reset headers, and idempotency guards for tool-bearing turns.
---

# Provider Rate-Limit Semantics

Treating every non-200 LLM gateway response as an identical transient error
creates retry storms, quota lockouts, and duplicate side effects.

## Status Code Classification

- **HTTP 429 (Too Many Requests):** Quota bucket exhausted across requests per
  minute (RPM), input tokens per minute (ITPM), output tokens per minute (OTPM),
  or concurrent stream limits. Immediate retries worsen bucket depletion.
- **HTTP 529 / 503 (Overloaded / Service Unavailable):** Upstream capacity
  congestion rather than tenant quota exhaustion. Short jittered backoff or
  immediate secondary-provider failover is appropriate.
- **HTTP 400 / 401 / 403 / 422:** Deterministic client, schema, or auth failure.
  Fail fast with zero retries so the agent does not burn quota on an invalid
  request.

## Header-Driven Backoff Rules

1. Honor `Retry-After` (seconds or HTTP-date) when present and bounded by the
   caller's maximum wait ceiling.
2. Fall back to provider reset headers (`x-ratelimit-reset-requests`,
   `x-ratelimit-reset-tokens`) when `Retry-After` is absent.
3. When no reset hint is present, apply full-jitter exponential backoff
   (`random(0, min(max_delay, base * 2^attempt))`) capped at 3 attempts per
   endpoint before escalating to failover.

## Non-Idempotent Tool-Call Guards

- Before retrying a turn that timed out after dispatch, check whether any
  external side effect (payment, email, git push, database write) already
  committed.
- Require caller-supplied idempotency keys for state-mutating tools; never
  auto-replay unkeyed side-effecting tool calls after a transport reset.
