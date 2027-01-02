# Distributed HTTP retries, idempotency keys and backoff reliability

A gateway returns 504 for a seat reservation. Should the client repeat the POST?

Start by checking the original operation. If the inventory change already
committed, a fresh key could reserve another seat. With a documented replay
contract, keep the original key and payload within their retention window.
Check the remaining deadline and any server cooldown before retrying.
Without enough evidence to repeat the write safely, reconcile the booking
by its business reference.

This Apache-2.0 Knowledge Pack records the query
`FROM chunk SEARCH "504 reservation" LIMIT 5`. The five hits include the
lost-response and delay-parsing runbooks. The build checks for both in the
authorized results, so a match in a skill summary alone cannot pass.

## Choose an investigation

| Symptom                                 | Skill                                                                                          | Runbook                                                                                                 |
| --------------------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| A POST timed out after a commit         | [Replay semantics](skills/idempotency-keys-and-replay-semantics/SKILL.md)                      | [Drop a response after commit](skills/idempotency-keys-and-replay-semantics/knowledge/lost-response.md) |
| Retries ignore a cooldown               | [Status codes and Retry-After](skills/retryable-status-codes-and-retry-after/SKILL.md)         | [Test both delay formats](skills/retryable-status-codes-and-retry-after/knowledge/parse-delay.md)       |
| Traffic spikes at each backoff interval | [Exponential backoff and jitter](skills/exponential-backoff-and-full-jitter/SKILL.md)          | [Measure a fleet burst](skills/exponential-backoff-and-full-jitter/knowledge/timer-bursts.md)           |
| Child work outlives the caller          | [Deadline propagation](skills/timeout-budgets-and-deadline-propagation/SKILL.md)               | [Trace an 800 ms budget](skills/timeout-budgets-and-deadline-propagation/knowledge/trace-budget.md)     |
| One failure triggers 81 leaf calls      | [Circuit breakers and retry budgets](skills/circuit-breakers-and-retry-amplification/SKILL.md) | [Gate recovery probes](skills/circuit-breakers-and-retry-amplification/knowledge/probe-recovery.md)     |

The skills distinguish HTTP method semantics from the API's replay contract.
The 409 and 422 examples follow the
[Idempotency-Key Internet-Draft](https://www.ietf.org/archive/id/draft-ietf-httpapi-idempotency-key-header-09.html).
The timing examples and 10% retry allowance are worked examples for testing
a policy. Size production limits from observed latency and spare capacity.

## Check the image

The [V5 image](verification/skills.v5) contains 33 chunks in 59,040 bytes.
Compare both values with [pins.json](verification/pins.json). The
[export report](verification/export-report.json) records the Apache-2.0
publish check with zero findings.

| Field       | Value                                                                     |
| ----------- | ------------------------------------------------------------------------- |
| `sha256`    | `b4b8ade8dfce214f2febf691604671856a8f1969c701b81002b00a5ac7c66c9a`        |
| `stateRoot` | `sha256-668e2eb45e60339bfa1b7532994f30e0a4ed4b5018fb8a2e4808a4ec787b9b9e` |

For a [read-only MCP mount](../../packages/mcp/README.md), use `skills`
as the mount ID, `box:reader` as the principal and absolute paths to the
image and [policy](verification/policy.json). Supply both pins, add the
configured agent ID to the mount's `agents` and provide a writable audit
directory. Ask `knolo_search` for `504 reservation` and use `knolo_get`
with the returned image ID, object ID and state root. A live MCP search
creates a separate receipt and may rank hits differently from this EQL query.

## Verify and rebuild offline

Use Node.js 20+ and a checkout with workspace dependencies installed.
From the repository root, check the supplied artifacts before regenerating them.

```sh
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
node examples/http-retries-idempotency-pack/verify.mjs
```

[verify.mjs](verify.mjs) checks the digest, image, state root, policy root
and publication report. It runs `knolo skill check` on all five skills
and looks up each runbook in the shared image. It verifies and cites both
bundles, checks [three rejected edits](verification/search.verify-tampered.json)
and compares a clean build against all eleven files byte for byte.

After editing a skill or runbook, regenerate and recheck with

```sh
node examples/http-retries-idempotency-pack/build.mjs
node examples/http-retries-idempotency-pack/verify.mjs
```

[build.mjs](build.mjs) uses [pack-lib.mjs](pack-lib.mjs) to run
`knolo skill pack` for each source directory in temporary storage. This
puts a `knowledge.v5` beside each `SKILL.md` before Box indexes the skills
scope. The build calls `buildBox` and `exportBox`, runs the query against
the exported bytes and evaluates the policy as `box:reader`. It constructs
a fixture audit record with the real result and authorization, a fixed
timestamp, zero duration and an ID derived from the state and result roots.
The CLI exports, verifies and cites both versions of the record.

Keep text files in LF form. Both scripts resolve the workspace two levels
above this example by default. Set `KNOLO_REPO_ROOT` to a built checkout
to run an external copy. No service or network connection is needed.

## Replay the query

Verify the [full bundle](verification/search.receipt.json) against the
pinned image. The [verification output](verification/search.verify.json)
includes the authorization decision.

```sh
node packages/cli/bin/knolo.mjs receipt verify examples/http-retries-idempotency-pack/verification/search.receipt.json --pack examples/http-retries-idempotency-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_66f17a0f6273f2d7bed52c35",
  "byteSha256": "b4b8ade8dfce214f2febf691604671856a8f1969c701b81002b00a5ac7c66c9a",
  "stateRoot": "sha256-668e2eb45e60339bfa1b7532994f30e0a4ed4b5018fb8a2e4808a4ec787b9b9e",
  "principal": "box:reader",
  "redactedCaller": false,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

Generate the [citation](verification/search.cite.json) for these bundle bytes.

```sh
node packages/cli/bin/knolo.mjs receipt cite examples/http-retries-idempotency-pack/verification/search.receipt.json --pack examples/http-retries-idempotency-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-c27e6d16c88eea5c940b0abf166ecbe50454a1221be74c6a165aaf7a1bd6c180",
  "pack": {
    "byteSha256": "b4b8ade8dfce214f2febf691604671856a8f1969c701b81002b00a5ac7c66c9a",
    "stateRoot": "sha256-668e2eb45e60339bfa1b7532994f30e0a4ed4b5018fb8a2e4808a4ec787b9b9e"
  }
}
```

The [redacted bundle](verification/redacted.receipt.json) omits the caller
and record digest but retains the query text. Its
[verification](verification/redacted.verify.json) uses the same receipt ID.
The [redacted citation](verification/verified-answer.json) binds a different
bundle hash.

```sh
node packages/cli/bin/knolo.mjs receipt verify examples/http-retries-idempotency-pack/verification/redacted.receipt.json --pack examples/http-retries-idempotency-pack/verification/skills.v5
node packages/cli/bin/knolo.mjs receipt cite examples/http-retries-idempotency-pack/verification/redacted.receipt.json --pack examples/http-retries-idempotency-pack/verification/skills.v5
```

A receipt is an integrity check. It does not mean a claim is proven.
Use the service's own records to decide whether a reservation committed.

## License

The five skills and their runbooks are original material released under
[Apache-2.0](../../LICENSE). The incidents and measurements are illustrative.
