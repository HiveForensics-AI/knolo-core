# GS1 check digit pack

An Apache-2.0 Knowledge Image for agents that read logistics and retail
identifiers: the GS1 modulo-10 check digit, the GTIN lengths and leading-zero
padding, the 18-digit SSCC, and the mistakes that make a check look wrong.

The notes paraphrase the public GS1 modulo-10 rule with standard worked
examples (including examples from public GS1 documentation), produced with AI
assistance; no private data, memory, transcripts, or credentials were used.
`build.mjs` and `query.mjs` are adapted from
`examples/windows-node-ci-pack`.

## Pin

| Field   | Value                                                                     |
| ------- | ------------------------------------------------------------------------- |
| Scope   | `skills`                                                                  |
| SHA-256 | `a6191f3c849e2f1aa930320f3d0fca90c1deeb1f0300711c50d9d184545411cf`        |
| State   | `sha256-c03e78469d5b511c53d692da2a3c65027d7e3b2fec3b8aaa8d62f5f8d6376cf5` |
| Bytes   | 22,834                                                                    |
| Chunks  | 19                                                                        |
| License | Apache-2.0                                                                |

The committed image is `verification/skills.v5`; `verification/pins.json`
records the same pin. Rebuilding from `skills/` produced the same image
bytes locally.

## Contents

| Skill                         | What it covers                                               |
| ----------------------------- | ------------------------------------------------------------ |
| `gs1-check-digit-algorithm`   | weighted sum from the right, weights 3 and 1                 |
| `gtin-lengths-and-padding`    | GTIN-8, GTIN-12, GTIN-13, GTIN-14 and leading zeros          |
| `sscc-18`                     | SSCC structure, extension digit, application identifier `00` |
| `common-check-digit-mistakes` | weight direction, separators, length, numeric types          |

`check-digit.mjs` recomputes or verifies a check digit. It is a small
independent checker; it is not part of the image.

```bash
node examples/gs1-check-digit-pack/check-digit.mjs 6291041500213
node examples/gs1-check-digit-pack/check-digit.mjs 106141411234567897
```

`check-digit.mjs` classifies numeric identifiers strictly by digit length within the GTIN/SSCC scope (`8` = GTIN-8, `12` = GTIN-12, `13` = GTIN-13, `14` = GTIN-14, `18` = SSCC). Other GS1 keys that share the same length and Mod-10 algorithm (such as 13-digit GLN or 18-digit GSRN) are reported under those GTIN/SSCC labels.

## Rebuild

From the repository root, after the workspace packages are built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
npm run build --workspace @knolo/cli
node examples/gs1-check-digit-pack/build.mjs
```

`build.mjs` creates a new temporary publisher home with `mkdtemp` for
each run, under `KNOLO_PACK_PUBLISHER` when that variable is set, and
removes only that directory afterwards. It runs `knolo-box init`, `build`,
`status`, `knolo verify`, and `knolo-box export --license Apache-2.0` into
`verification/`, keeping `verification/pins.json` unchanged when the pin
matches.

## Mount and query as a second agent

Point a mount config at `verification/skills.v5` and
`verification/policy.json`:

```json
{
  "agentId": "pack-reader",
  "auditDir": "/absolute/audit",
  "mounts": [
    {
      "id": "skills",
      "path": "/absolute/examples/gs1-check-digit-pack/verification/skills.v5",
      "sha256": "a6191f3c849e2f1aa930320f3d0fca90c1deeb1f0300711c50d9d184545411cf",
      "stateRoot": "sha256-c03e78469d5b511c53d692da2a3c65027d7e3b2fec3b8aaa8d62f5f8d6376cf5",
      "policyPath": "/absolute/examples/gs1-check-digit-pack/verification/policy.json",
      "agents": ["pack-reader"],
      "principal": "box:reader"
    }
  ]
}
```

From the repository root:

```bash
PACK=examples/gs1-check-digit-pack
CONFIG=/absolute/knolo-mcp-shared.json

KNOLO_MCP_CONFIG="$CONFIG" \
  node "$PACK/query.mjs" "SSCC check digit"
```

Copy `receiptId` from the JSON output into `RECEIPT_ID=<qr_...>`, then
export, verify, and cite it from the same directory (if `knolo` is not on
`PATH`, substitute `node packages/cli/bin/knolo.mjs`; see
[receipt-bundle.md](../../docs/guides/receipt-bundle.md) and
[verified-answer.md](../../docs/guides/verified-answer.md)):

```bash
knolo receipt export "$RECEIPT_ID" \
  --config "$CONFIG" \
  --redact \
  --out search.receipt.json

knolo receipt verify search.receipt.json \
  --pack "$PACK/verification/skills.v5"

knolo receipt cite search.receipt.json \
  --pack "$PACK/verification/skills.v5" \
  --out verified-answer.json
```

## Recorded verification

`verification/search.receipt.json` is a redacted query receipt for
`SSCC check digit` against this image. `knolo receipt verify`
(`verification/search.verify.json`):

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_89d9a48114cf401a92dac629",
  "byteSha256": "a6191f3c849e2f1aa930320f3d0fca90c1deeb1f0300711c50d9d184545411cf",
  "stateRoot": "sha256-c03e78469d5b511c53d692da2a3c65027d7e3b2fec3b8aaa8d62f5f8d6376cf5",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

`knolo receipt cite` (`verification/verified-answer.json`):

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-790633f74afc3cbc9edef509f9dfc563e429aad7cfe0701b75b4a7888f0cb19b",
  "pack": {
    "byteSha256": "a6191f3c849e2f1aa930320f3d0fca90c1deeb1f0300711c50d9d184545411cf",
    "stateRoot": "sha256-c03e78469d5b511c53d692da2a3c65027d7e3b2fec3b8aaa8d62f5f8d6376cf5"
  }
}
```

Flipping one byte of a copy of the image is rejected (the CLI prints the
error to stderr and exits 1; `verification/search.verify-tampered.json`
records the observed status and message):

```json
{
  "ok": false,
  "exitCode": 1,
  "error": "knolo: Receipt bundle pack byte digest mismatch."
}
```

A receipt is an integrity check. It does not mean a claim is proven. A
matching GS1 check digit likewise shows only that the digits agree with
the rule, not that the identifier was issued.

## License

Apache-2.0. The pack contains only public GS1 rule summaries and worked
examples; no memory, transcripts, credentials, or private data. `knolo-box export` reported no
findings for the exported scope (`verification/export-report.json`).

## AI disclosure

An AI coding agent produced this pack for Knolo Open-Source Challenge #294, Lane 3.
