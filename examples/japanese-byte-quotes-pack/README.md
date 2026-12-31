# Japanese byte provenance

Refs #294 · Lane 3 · Apache-2.0

Compare exact Unicode code points under the declared strict decoder. Never infer the original encoding from decode success. Ranges are half-open byte offsets. Preserve width and composition.

Python strict codecs give two readings of 8160. CP932 yields U+FF5E and Shift JIS yields U+301C. The fixture stores raw hex and SHA-256, decoder, output UTF-8 hex and byte spans. The invalid lead byte and missing decoder have no output. NFC/NFD and halfwidth/fullwidth comparisons are exact even when normalization could collapse them.

### Reproduce from the repository root

```sh
npm ci
npm run build -w @knolo/core
npm run build -w @knolo/box
npm run build -w @knolo/mcp
python3 examples/japanese-byte-quotes-pack/test_decisions.py
node examples/japanese-byte-quotes-pack/smoke.mjs
```

Passed on Linux with Node 24 and Python 3.12. The independent Python test checks 10 fixed outcomes. The separate stdio smoke uses workspace Box, then Knolo MCP 0.2.7 and CLI 6.2.14 (workspace and npm). It retrieves each complete record and compares it with the fixture, exports a real query for the first rejection case, verifies and cites it in a fresh directory and rejects a one-byte image change. The image, receipt and output are included.

Synthetic examples only. A receipt checks query integrity. It cannot establish the correctness of a decision, actual device safety or standards compliance. No model calls or hardware tests.

### Inspect the evidence

The [fixture](cases.json) keeps the expected outcomes separate from the searchable records. Match means the stated condition holds under the exercise rules, reject means it fails, and hold means evidence is insufficient. The exported query identifies case 1. See the [actual output](verification/output.txt), [mount guide](../../docs/guides/pack-share-mount.md) and [receipt guide](../../docs/guides/receipt-bundle.md).

- sha256 `08e3851f04c4c85e9234b42981e393a55103444452424c10aff425184e95722c`
- stateRoot `sha256-22090d2d5295803ae7667165901ceeffc1e5fb8d5d3a2d034a6b21fb8e884579`

```sh
cd examples/japanese-byte-quotes-pack/verification
node ../../../packages/cli/bin/knolo.mjs receipt verify proof.json --pack skills.v5
node ../../../packages/cli/bin/knolo.mjs receipt cite proof.json --pack skills.v5
```

Pass a new directory as the optional argument to smoke.mjs to retain a new pair. Paths, timing and receipt IDs can vary.
