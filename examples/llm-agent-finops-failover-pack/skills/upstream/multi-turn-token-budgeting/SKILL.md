---
name: multi-turn-token-budgeting
description: Quadratic context growth modeling, tool-output truncation ceilings, reasoning-token billing multipliers, and compaction triggers.
---

# Multi-Turn Token Budgeting

Autonomous tool-using agents suffer quadratic input-token inflation because
every new turn replays all prior turns plus every uncompacted tool output.

## Quadratic Growth Model

For a session with static prefix `P`, average per-turn delta `D` (assistant
response plus tool outputs), and `N` turns, cumulative input tokens follow:

`total_input_tokens = N * P + D * N * (N - 1) / 2`

A 20-turn debugging loop with `P = 4,000` and `D = 2,500` consumes `555,000`
input tokens even though the final context window only holds `54,000` tokens.

## Tool-Output Truncation Ceilings

- Cap raw stdout, stack traces, and HTTP responses before appending them to
  conversation history (recommended default: 4 KB head + 4 KB tail with an
  explicit byte-truncation marker and local log file pointer).
- Never inline multi-megabyte JSON dumps, lockfiles, or base64 blobs into tool
  return payloads; write them to disk and return structured summaries or line
  ranges.
- Deduplicate repeated directory listings and unchanged file reads across turns.

## Reasoning Tokens and Compaction Thresholds

- Track thinking/reasoning tokens separately from visible output tokens; many
  providers bill reasoning tokens at the full output token rate even when hidden
  from the user.
- Trigger deterministic context compaction when active context exceeds 70% of
  the target working window (or when turn count crosses 12 turns), preserving
  pinned decisions, open errors, and exact file paths while dropping raw tool
  logs.
