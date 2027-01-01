# Run log

A run log is an integrity check. It does not mean a claim is proven.
`@knolo/runlog` writes one append-only `knolo-runlog-v1` chain per agent
run. The package is not published in this batch.

Each entry stores `version`, `runId`, `seq`, `stepId`, `parentStepId`,
`kind`, `recordedAt`, `clock`, `data`, `prevEntryDigest`, and
`entryDigest`. The digest is
`digestDomain('runlog-entry', canonicalCbor(entryWithoutEntryDigest))`.
The run root is the final `entryDigest`. `recordedAt` is local-clock time.

Kinds are `run.started`, `step.started`, `step.completed`, `model.call`,
`tool.call`, `tool.result`, `retrieval`, `approval`, `run.completed`, and
`run.failed`. A tool call is written before the tool runs, so a crash
leaves evidence of an unfinished call.

Sensitive contents stay outside the hashed body. Each redactable field
stores
`digestDomain('runlog-field', canonicalCbor({ runId, seq, field, salt, value }))`
with a fresh 32-byte salt. Disclosed values and salts live in
`run.secrets.jsonl`. Tool names, model ids, and timestamps stay visible.

Canonical rules: safe integers only, fractional model parameters as
decimal strings, and no NaN, sparse arrays, cycles, or unknown fields.
Files use mode `0o600`. A failed write rejects and the writer refuses
further appends.

Fixed clock, random bytes, and inputs produce identical bytes. See
`packages/runlog/test/golden/sample-run.json`.
