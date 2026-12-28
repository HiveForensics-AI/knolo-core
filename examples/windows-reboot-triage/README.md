# One restart, two records

A support agent sees Kernel-Power 41 and EventLog 6008 for one previously
delimited Windows startup. Should the handoff say there were two outages?
Both can describe the same interruption. Start with **one unclean restart,
cause open**. Change just the decimal bugcheck field from 0 to 159 and the
agent should also look for a matching stop report for `0x0000009F`.

This Apache-2.0 example routes synthetic records to four original, sourced
field notes. It runs on any OS supported by the workspace. It never reads
a machine's event log.

## Replay from the repository root

With the workspace's Node and npm prerequisites, run

```sh
npm ci
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/windows-reboot-triage/smoke.mjs
```

After setup, the smoke test works offline. It builds and exports the four
notes with knolo-box in a temporary home, checks both pins against the
sample and mounts the image in a local MCP server over stdio. It checks
the top result for each topic down to the body heading, exports a fresh
caller-redacted receipt, then runs `knolo receipt verify` and
`knolo receipt cite` on both the fresh bundle and the committed sample.
Finally it checks that changing one byte of the image breaks verification.
The temporary build and audit directory are removed on exit.

## Route a handoff

Import `topicsFor` from [triage.mjs](triage.mjs). Supply one machine and
one bounded transition at a time. Pass normalized System records with a
provider name, integer ID and optional unsigned numeric `bugcheckCode`.
The function returns search terms. Call `knolo_search` once per term.

| System observation | Guidance to retrieve |
| --- | --- |
| Kernel-Power 41 and/or EventLog 6008 | [Correlate the records](skills/restart-correlation/SKILL.md) once |
| 41 with a positive code, or WER-SystemErrorReporting 1001 | [Compare decimal and hex codes](skills/stop-code/SKILL.md) |
| User32 1074, even alongside 41 | [Keep intent separate from outcome](skills/request-history/SKILL.md) |
| No recognized provider and ID pair in System | [Check the source](skills/provider-scope/SKILL.md) |

The router does no time-based grouping. It ignores free text and uses a
fixed query vocabulary because a redacted bundle still contains the query.
A string such as `"159"` needs local normalization before it can add a topic.
A verified receipt attests to retrieval integrity. Incident boundaries and
causal conclusions still require independent review.

## Recorded run

[Sample bundle](sample.receipt.json) for `unclean restart` under `box:reader`.
The rebuilt image should have the same pins across runs with LF sources.

| Field | Value |
| --- | --- |
| Image SHA-256 | `b7f7a57e5da958f5c0b7b934392c3c312b533dd3bc554b4272a0aa2a3dc49c16` |
| State root | `sha256-d0b767e86e59e415d1ae625bf3ab96dbb0d12d7094ee3986814f9c71874e0fa1` |
| Verify | `ok=true`, `integrity=record-and-replay`, `decision=allow`, `redactedCaller=true` |
| Cite | `knolo-verified-answer-v1` |
| Cited bundle | `sha256-7d7b1b98a6dac71235a964dc706f623fe392e81798ff8fccd27d5fa00735abb1` |

The new receipt has its own ID, timestamp and bundle hash. See the
[pack workflow](../../docs/guides/pack-share-mount.md) and
[portable receipts](../../docs/guides/receipt-bundle.md) for manual use.
