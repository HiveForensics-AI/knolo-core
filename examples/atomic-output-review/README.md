# Atomic output review pack

A small open Knowledge Pack for agents reviewing filesystem output in Node tools.
The original notes cover no-replace publication, temporary-file ownership,
rollback and stalled-download output errors. They describe observations behind
[PR475](https://github.com/HiveForensics-AI/knolo-core/pull/475),
[PR478](https://github.com/HiveForensics-AI/knolo-core/pull/478) and
[PR487](https://github.com/HiveForensics-AI/knolo-core/pull/487).
All three were open on 2026-12-12. This pack does not depend on their patches.

Lane 3 contribution for [challenge294](https://github.com/HiveForensics-AI/knolo-core/issues/294).
Original notes and artifacts are Apache-2.0 under the repository [license](../../LICENSE).
Prepared with AI assistance. No private memory, transcripts, credentials or
third-party corpus are included. The files-only Box config leaves every other
scope empty. No model, registry or network service is needed after installing dependencies.

## Verify the transferred image and receipt

From the repository root, with Node20+ and the workspace built (`npm ci`, then
`npm run release:check`):

```bash
node packages/cli/bin/knolo.mjs receipt verify examples/atomic-output-review/review.receipt.json --pack examples/atomic-output-review/review.v5
node packages/cli/bin/knolo.mjs receipt cite examples/atomic-output-review/review.receipt.json --pack examples/atomic-output-review/review.v5
```

Actual output is saved in [verification.json](verification.json). The receipt
was created by a real stdio MCP search for `staging ownership`; `knolo_get`
matched its excerpt and `knolo_verify` accepted the mount. Verify and cite then
ran against copies in a separate temporary directory. A one-byte image change
was rejected. Caller details are redacted; the public query stays in the proof.
A receipt verifies retrieval and authorization against pinned bytes. It does
not prove the advice, filesystem durability, prize eligibility or an answer sentence.

[pin.json](pin.json) records the image and source hashes. The committed image has:

- SHA-256: `2ad842454b3ddb849fe90c00704ddc939114bb51a696fb3e30c2de76a4f3af9a`
- stateRoot: `sha256-ed68243d02527f01833eca002b2cc430a6bce6d0b2139dabf6e6855bb1279f5e`
- Five chunks, each from [sources/review.md](sources/review.md), with Box source/line provenance headers.

## Rebuild from the original notes

```bash
cd examples/atomic-output-review
node ../../packages/box/bin/knolo-box.mjs build --config box.config.json
node ../../packages/box/bin/knolo-box.mjs export --config box.config.json --out work/export --scope files --license Apache-2.0
```

This writes the rebuilt image and report under ignored `work/`. It leaves the
committed image and receipt intact. Export runs publication checks without a
private-data or findings override. A changed source needs a new pin and query receipt.

## Query it again through MCP

From the repository root:

```bash
node packages/cli/bin/knolo.mjs mount add sha256:2ad842454b3ddb849fe90c00704ddc939114bb51a696fb3e30c2de76a4f3af9a --path examples/atomic-output-review/review.v5 --policy examples/atomic-output-review/policy.json --config examples/atomic-output-review/work/knolo-mcp.json --id atomic-output-review --agent reviewer --audit-dir examples/atomic-output-review/work/audit
node packages/mcp/bin/knolo-mcp.mjs --config examples/atomic-output-review/work/knolo-mcp.json
```

Connect with an MCP host as described in [Share and mount](../../docs/guides/pack-share-mount.md).
Call `knolo_search` with `{"query":"staging ownership","limit":4}`. The matching
chunk explains keeping staging ownership until publication, preserving the
original failure and checking queue recovery. `knolo_get` uses the returned
object ID and state root. Use the new receipt ID to export another bundle:

```bash
node packages/cli/bin/knolo.mjs receipt export <receipt-id> --config examples/atomic-output-review/work/knolo-mcp.json --out examples/atomic-output-review/work/new.receipt.json --redact
node packages/cli/bin/knolo.mjs receipt verify examples/atomic-output-review/work/new.receipt.json --pack examples/atomic-output-review/review.v5
```

See [Portable receipt bundle](../../docs/guides/receipt-bundle.md) for the existing
export, verify and cite contracts. Absolute-path mount configs and raw audit
records stay in `work/`; the image, policy and redacted bundle are portable.
