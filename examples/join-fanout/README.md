# When a balanced reconciliation is wrong

This Apache-2.0 example uses original synthetic data only. Two lines and two payments for one invoice produce four pairs. Both sums rise from 1000 to 2000 cents, so a zero difference masks a double count. The smoke checks this independently of retrieval. See [the checklist](guide.md) for a safer merge and the limits of what can be inferred.

From a built checkout (core, tools, box, mcp and cli), run:

```sh
node examples/join-fanout/smoke.mjs
```

The script builds a skills image in a temporary home, exports it with knolo-box, mounts the pinned copy in a local MCP server and searches for `invoice fanout`. It checks the excerpt, exports the query receipt and verifies the citation against the same image. No registry or model required. To retain a shareable pair, pass a **new** directory:

```sh
node examples/join-fanout/smoke.mjs ./fanout-proof
node packages/cli/bin/knolo.mjs receipt verify fanout-proof/proof.json --pack fanout-proof/skills.v5
node packages/cli/bin/knolo.mjs receipt cite fanout-proof/proof.json --pack fanout-proof/skills.v5
```

Observed on Windows with the published CLI 6.2.11 for the receipt commands and workspace box 0.1.4 at 386962e (selected fields; bundle identifiers vary):

```text
sha256: 8a8043b9f5b43193e09155e60784f9b235fef7d588b9c3307635211c1781bf41
stateRoot: sha256-e071dfbdfcab8618962d3abd1c7ab3915c519cfdc2495e111099a3a7d8c85a80
verify: ok=true integrity=record-and-replay decision=allow
cite: version=knolo-verified-answer-v1
bundleSha256: sha256-a28b10352ecc4a5a823e8bf81aefa0585f3b0d2a0a31c10cf0c83979d6f3abe0
```

The receipt checks integrity and replay, not the truth of a claim or the correctness of a ledger. See [pack sharing](../../docs/guides/pack-share-mount.md) and [receipt bundles](../../docs/guides/receipt-bundle.md).
