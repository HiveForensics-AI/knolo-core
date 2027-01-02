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

`knolo verify-run <run-log>` checks the chain offline. It does not contact
a registry. Pass `--packs` and `--receipts` when the log has retrievals.
`--lock` resolves historical pack pins from `knolo.lock.json` and the local
cache. `--answer` recomputes the final answer commitment. `--expect-root`
compares the final entry digest. An incomplete run exits non-zero unless
`--allow-incomplete` is set. `--json` prints the verification report.
Unsigned logs still verify and are reported as unsigned. A signed log
still verifies the chain without `--keys`, and the report stays unsigned
until the auditor keyring checks the signature. `--require-signature` and
`--require-anchor` fail closed. `--keys` supplies the auditor keyring.
Embedded checkpoint keys are not trusted.

`knolo run seal <run-log> --key <path>` writes an Ed25519 checkpoint beside
the log. Signing does not change entry digests. Optional
`--anchor rfc3161 --tsa <url>` is the only networked run-log operation and
must be explicit. `recordedAt` remains local-clock time. An anchor only
proves that the run existed by the anchored time. `knolo verify-run` checks
anchors offline.

`knolo run export <run-log> --out <dir>` writes a new directory and refuses
to overwrite. The export includes the canonical log, JSON, linked receipts,
signatures, anchors, and a manifest of SHA-256 digests. `knolo verify-run`
accepts that export directory. `knolo run report <export-dir> --out
<report.html>` lists steps in order, escapes HTML, and omits absolute
paths, tokens, and secrets. `knolo run report verify` recomputes the export
digests. A derived OpenTelemetry or in-toto file does not change the
canonical log.

When a run completes, `knolo run journal <run-log> --audit-dir <dir>`
records the run id and run root in the receipt journal. Retrievals may
name `journalSeq`. Retention archives receipts and does not silently
remove a receipt referenced by a retained run. A parent records a child
run id at start and the child run root at finish. The child records the
parent run id at start. `knolo run tree` fails on a missing, mismatched,
or cyclic child. Optional RFC 6962 inclusion proofs leave the v1 chain
unchanged. Existing v1 logs without the new optional entries still verify.

`knolo run redact <run-log> --seq <n> --field <name> --out <dir>` writes a
new export. It refuses to overwrite the source. Redacting an export does
not erase the original local file. `--remove-local` removes the disclosed
content from local storage. A redacted field keeps its commitment, so
entry digests and the run root stay the same. Tool names, model ids, and
timestamps stay visible. `redactFromStart` records selected fields as
redacted when the run is written.

Core `KnowledgeRunV1` can record opt-in `run.tool_called` and
`run.tool_completed` events. Pass `recordToolCalls: true` to
`executeKnowledgeAgentRunV1`. The call event is persisted before the tool
runs. If that persist fails, the tool is not executed. Events store the
call id, tool name, and input or output digest. They do not store raw
tool content. Default runs stay byte-identical when recording is off.
`onToolEvent` lets a caller copy those events into `@knolo/runlog`. It
also receives a failed result when a tool throws or returns something that
cannot be recorded. Pass fractional values as decimal strings. A result with
a fractional number is recorded as `invalid_result` and fails the run.
`@knolo/core` does not depend on `@knolo/runlog`.
