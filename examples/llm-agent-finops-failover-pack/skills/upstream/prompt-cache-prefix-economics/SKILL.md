---
name: prompt-cache-prefix-economics
description: Prefix-cache invariance rules, volatile header traps, TTL windows, and multi-turn cache-read break-even calculations for LLM agents.
---

# Prompt-Cache Prefix Economics

Prompt caching reduces input token cost only when the leading byte sequence of
system instructions, tool schemas, and static context remains identical across
consecutive turns.

## Invariant Prefix Ordering

Order every request payload from least volatile to most volatile:

1. Static system prompt and safety invariants.
2. Canonical, alphabetically sorted tool declarations (JSON keys sorted deterministically).
3. Pinned reference packs or static repository summaries.
4. Conversation history (older turns frozen; append-only tail).
5. Per-turn volatile metadata (current timestamp, trace id, ephemeral user input) placed strictly at the end.

## Volatile Prefix Invalidation Traps

- Injecting a live `Date.now()` clock, request UUID, or random nonce inside the
  system prompt invalidates 100% of the prompt cache on every turn.
- Re-ordering tool definitions or dynamically filtering tools between turns
  breaks prefix matching from the first mutated tool declaration onward.
- Mutating an earlier assistant or tool-result message in place forces a full
  cache rewrite of every subsequent turn.

## Break-Even and TTL Checks

- Verify the provider's minimum cacheable prefix length (commonly 1,024 to 4,096
  tokens) before relying on cache discounts.
- Account for cache write surcharge versus cache read discount: when a cache
  write carries a 1.25x surcharge and reads cost 0.10x, a static prefix breaks
  even on turn 2 and saves roughly 75% to 85% of prefix spend over a 10-turn
  agent loop.
- If idle gaps between turns exceed the provider's cache TTL (commonly 5 minutes
  for ephemeral caches unless extended TTL is configured), batch independent
  tool calls within the same turn to keep the prefix warm.
