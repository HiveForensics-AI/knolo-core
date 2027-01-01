# Deterministic agent run logs (`@knolo/runlog`)

`@knolo/runlog` writes an append-only, hash-chained `knolo-runlog-v1` JSONL
record for an agent run. A run log records what happened during execution:
steps, observed model prompts and responses, pre-execution tool calls and tool
results, Knowledge Image retrievals, approvals, and the final run seal.

A run log is an integrity and provenance record. Verifying a run log checks
digests, commitments, and hash-chain links; it does not rerun the model and does
not prove that an answer is true.

## Entry envelope and digest domain

Every JSONL line is a canonical sorted-key JSON object with:

- `version`: `"knolo-runlog-v1"`
- `runId`: run identifier (`run_<32-hex>` by default)
- `seq`: contiguous zero-based integer (`0` for `run.started`, `1, 2, ...`)
- `stepId` and `parentStepId`: step lineage (`null` on run-level events)
- `kind`: one of `run.started`, `step.started`, `step.completed`, `model.call`,
  `tool.call`, `tool.result`, `retrieval`, `approval`, `run.completed`, or
  `run.failed`
- `recordedAt`: non-negative safe integer timestamp in epoch milliseconds
- `clock`: `"local"`
- `data`: typed payload for `kind`
- `prevEntryDigest`: `null` at `seq: 0`, otherwise the preceding `entryDigest`
- `entryDigest`: `digestDomain("runlog-entry", canonicalCbor(entryWithoutEntryDigestAndDisclosures))`

The run root returned by `run.complete(...)` is the final `entryDigest`.

## Salted field commitments

Sensitive fields (`run.input`, `model.prompt`, `model.response`, `tool.input`,
`tool.output`, `approval.reason`, and `run.answer`) are stored from the start as
salted field commitments:

```json
{
  "commitment": "sha256-...",
  "disclosure": {
    "salt": "<64 lowercase hex chars (32 random bytes)>",
    "value": "..."
  }
}
```

Each commitment uses `digestDomain("runlog-field-<name>", canonicalCbor({ salt, value }))`.
`entryDigest` hashes only `{ commitment }` for salted fields, so later redaction
(`redactRunLogField`) removes `disclosure` without changing any `entryDigest` or
breaking the `prevEntryDigest` chain. While `disclosure` is present,
`verifyRunLogEntries` recomputes and checks every commitment.

## Canonical encoding rules

- Only safe integers (`Number.isSafeInteger(n)` and not `-0`) are permitted as
  numeric values. Fractional model parameters such as `temperature` must be
  recorded as decimal strings (for example `"0.2"`).
- `NaN`, `Infinity`, `-0`, `undefined` array items, sparse arrays, circular
  references, non-plain objects, and unpaired UTF-16 surrogates are rejected.
- Object keys are sorted lexicographically so key insertion order never changes
  `entryDigest` or serialized JSONL bytes.
- Writes are serialized per run into a `0o600` file (`<runId>.jsonl`). Record
  `tool.call` before executing the tool so an unexpected crash leaves evidence
  of an unfinished call. If a disk write fails, the call rejects and the writer
  refuses all subsequent appends instead of continuing with a gap in the chain.

## Schema

- [`knolo-runlog-v1.schema.json`](../../schemas/runlog/knolo-runlog-v1.schema.json)
- Package reference: [`packages/runlog/README.md`](../../packages/runlog/README.md)
