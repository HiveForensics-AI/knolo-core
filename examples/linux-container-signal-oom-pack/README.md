# Linux container signals, PID 1 and OOM reliability

A Pod exited with code 137 during a rollout. Should you increase the memory
limit or give the server more time to drain?

This Apache-2.0 Knowledge Pack gives a coding agent two places to look
before it edits a manifest. Compare the old container's OOM counters and
victim records with the deletion timeline, hook duration and last accepted
request. The recorded query `FROM chunk SEARCH "137 grace" LIMIT 5` retrieves
four chunks across the memory and shutdown skills. The same pack covers
worker supervision, latency under CPU quotas and local storage failures.

## What to ask

| Incident                                     | Skill                                                                                      | Runbook                                                                                                |
| -------------------------------------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| Ctrl+C works, but a normal stop times out    | [PID 1 and signal forwarding](skills/pid1-signal-forwarding-and-zombies/SKILL.md)          | [Trace the parent and reaper](skills/pid1-signal-forwarding-and-zombies/knowledge/trace-the-parent.md) |
| Requests reset during a rollout              | [Graceful shutdown](skills/graceful-shutdown-sigterm-and-drain/SKILL.md)                   | [Reconstruct the drain timeline](skills/graceful-shutdown-sigterm-and-drain/knowledge/rollout.md)      |
| Exit 137 follows a burst of uploads          | [cgroup v2 memory and OOM](skills/cgroup-v2-memory-and-oom-killer/SKILL.md)                | [Separate kill events from reclaim](skills/cgroup-v2-memory-and-oom-killer/knowledge/exit-137.md)      |
| Tail latency spikes on a lightly loaded node | [CPU bandwidth and CFS quotas](skills/cpu-throttling-and-cfs-quotas/SKILL.md)              | [Measure a quota window](skills/cpu-throttling-and-cfs-quotas/knowledge/quota-window.md)               |
| Disk usage stays high after rotation         | [Ephemeral storage and descriptor limits](skills/ephemeral-storage-and-fd-limits/SKILL.md) | [Find open deleted logs](skills/ephemeral-storage-and-fd-limits/knowledge/missing-space.md)            |

## Pin

The [V5 image](verification/skills.v5) contains 31 chunks in 54,165 bytes.
Check these values against [pins.json](verification/pins.json) before
mounting it. The [export report](verification/export-report.json) records
the Apache-2.0 publish check with zero findings.

| Field       | Value                                                                     |
| ----------- | ------------------------------------------------------------------------- |
| `sha256`    | `df86dcb778abb6e12197aa8cf1dafc3f7c77a245894ccfcbd9a31fc27c868c69`        |
| `stateRoot` | `sha256-9ee55c98f17ca0b573a267d631505c483a6349889318312bea63a83c06964e64` |

For a [read-only MCP mount](../../packages/mcp/README.md), set `id` to
`skills`, `path` to the absolute image path, `policyPath` to the absolute
path of [policy.json](verification/policy.json), and `principal` to
`box:reader`. Include the agent ID in `agents` and copy both pins above.
Provide a writable audit directory. Ask `knolo_search` for `137 grace`, then
use the object ID and state root with `knolo_get`. A live search produces
its own receipt and can rank hits differently from the direct EQL query.

## Verify and rebuild

With Node.js 20+ and workspace dependencies installed, run these commands
from the repository root. Verify the supplied files first.

```sh
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
node examples/linux-container-signal-oom-pack/verify.mjs
```

[verify.mjs](verify.mjs) checks the image digest, state root, policy root
and publish report. It runs `knolo skill check` for each skill and looks
for a hit from each packaged runbook in the shared image. It replays and
cites both bundles, checks [three rejected edits](verification/search.verify-tampered.json)
and builds a fresh copy in a temporary directory. All eleven files must
match byte for byte.

To regenerate the artifacts after editing the source, run

```sh
node examples/linux-container-signal-oom-pack/build.mjs
node examples/linux-container-signal-oom-pack/verify.mjs
```

[build.mjs](build.mjs) uses [pack-lib.mjs](pack-lib.mjs) to run
`knolo skill pack` in a temporary directory. This gives Box a `knowledge.v5`
beside each `SKILL.md` so the runbooks are indexed too. Only the skills
scope is populated. The build calls `buildBox` and `exportBox`, queries
the exported image as `box:reader` and records the result and authorization
in a local audit record. The fixture uses a fixed clock, zero duration and
a receipt ID derived from the image and result roots. The CLI exports,
verifies and cites both bundles. No existing pins or receipts are needed
to rebuild. Keep source files in LF form.

Both scripts locate the checkout two levels above the example. Set
`KNOLO_REPO_ROOT` to a built checkout to run an external copy. Verification
works offline and requires no Linux host or running cluster.

## Replay the recorded query

Check the [full receipt](verification/search.receipt.json) against the
image. The [verification result](verification/search.verify.json) includes
the principal, both pins and the authorization decision.

```sh
node packages/cli/bin/knolo.mjs receipt verify examples/linux-container-signal-oom-pack/verification/search.receipt.json --pack examples/linux-container-signal-oom-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_8946b003aefa70e4f975bbc9",
  "byteSha256": "df86dcb778abb6e12197aa8cf1dafc3f7c77a245894ccfcbd9a31fc27c868c69",
  "stateRoot": "sha256-9ee55c98f17ca0b573a267d631505c483a6349889318312bea63a83c06964e64",
  "principal": "box:reader",
  "redactedCaller": false,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

Generate a [citation](verification/search.cite.json) bound to the exact
bundle bytes.

```sh
node packages/cli/bin/knolo.mjs receipt cite examples/linux-container-signal-oom-pack/verification/search.receipt.json --pack examples/linux-container-signal-oom-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-b6e306b374a5f57ee5157a692dac36198b01fba30fd431aaf054f0936d1e55d1",
  "pack": {
    "byteSha256": "df86dcb778abb6e12197aa8cf1dafc3f7c77a245894ccfcbd9a31fc27c868c69",
    "stateRoot": "sha256-9ee55c98f17ca0b573a267d631505c483a6349889318312bea63a83c06964e64"
  }
}
```

The [redacted bundle](verification/redacted.receipt.json) omits the caller
and record digest. It retains the query, so review the text before sharing.
Its [verification](verification/redacted.verify.json) shows the same
receipt ID. The [redacted citation](verification/verified-answer.json)
has a different bundle hash.

```sh
node packages/cli/bin/knolo.mjs receipt verify examples/linux-container-signal-oom-pack/verification/redacted.receipt.json --pack examples/linux-container-signal-oom-pack/verification/skills.v5
node packages/cli/bin/knolo.mjs receipt cite examples/linux-container-signal-oom-pack/verification/redacted.receipt.json --pack examples/linux-container-signal-oom-pack/verification/skills.v5
```

A receipt is an integrity check. It does not mean a claim is proven.
Diagnosing the original exit still requires observations from the affected
container.

## License

The five skills and runbooks are original material released under
[Apache-2.0](../../LICENSE). The worked examples use illustrative numbers.
The pack contains no production logs or personal paths.
