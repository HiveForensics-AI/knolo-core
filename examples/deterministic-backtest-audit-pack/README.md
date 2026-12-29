# Deterministic Backtest Audit Pack

An Apache-2.0 Knowledge Image for agents building, testing, and auditing
quantitative trading engines and backtest suites. It covers five recurring
engineering failure modes: binary floating-point rounding drift,
locale-dependent numeric parsing, nondeterministic catalogs, partial-fill stop
resizing, and fee-blind or synthetic-regime overfitting.

No model calls, no private data, and no secrets were used.

## Pin

| Field   | Value                                                              |
| ------- | ------------------------------------------------------------------ |
| Scope   | `skills`                                                           |
| SHA-256 | `738cdbb25f83e9055e512788bb855e0c4353899d807800f8656144ea1b76d307` |
| State   | `sha256-47b744c9b5a0e145ba226e42721e32609e6261d19016ebb5616cacb010fc221c` |
| Bytes   | 25,315                                                             |
| Chunks  | 19                                                                 |
| License | Apache-2.0                                                         |

The committed image is `verification/skills.v5`; `verification/pins.json` and
`verification/export-report.json` record the same pin. All skill files use LF
line endings.

## Contents

| Skill                            | What it covers                                                                        |
| -------------------------------- | ------------------------------------------------------------------------------------- |
| `fixed-point-decimal-arithmetic` | Base-10 decimal accounting, tick/lot quantization, tight indicator test tolerances    |
| `locale-invariant-serialization` | Invariant numeric parsing/formatting across `,` vs `.` OS locales and UTC ISO-8601    |
| `deterministic-catalog-pinning`  | Engine commit + SHA-256 dataset pinning, 2x canonical `result.json` diff verification |
| `partial-fill-stop-hygiene`      | Reduce-only stop resize capping, `onlyWhenFlat`, cooldowns, daily drawdown caps       |
| `strategy-overfitting-checks`    | Originality checks, net-of-fee drag, disclosing synthetic uptrend limits              |

## Rebuild

From the repository root, after building `@knolo/core`, `@knolo/box`, and `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/deterministic-backtest-audit-pack/build.mjs
```

`build.mjs` uses a temporary publisher home (`KNOLO_PACK_PUBLISHER` overrides
it), runs `knolo-box init`, `build`, `status`, `knolo verify`, and
`knolo-box export --license Apache-2.0` into `verification/`.

## Mount, Query, and Verify Receipts

Run the offline end-to-end smoke test (verifies the committed pin, queries over
stdio MCP, exports a redacted receipt, confirms tampered receipts fail closed,
and emits a `knolo-verified-answer-v1` citation):

```bash
node --test examples/deterministic-backtest-audit-pack/smoke.mjs
```

Manual commands against `verification/skills.v5` and `verification/policy.json`:

```bash
KNOLO_MCP_CONFIG=/absolute/knolo-mcp.json \
  node examples/deterministic-backtest-audit-pack/query.mjs "reduce-only partial fill stop"

knolo receipt export <qr_...> --config /absolute/knolo-mcp.json --redact \
  --out search.receipt.json
knolo receipt verify search.receipt.json --pack examples/deterministic-backtest-audit-pack/verification/skills.v5
knolo receipt cite search.receipt.json --pack examples/deterministic-backtest-audit-pack/verification/skills.v5 \
  --out verified-answer.json
```

## Recorded Verification

A receipt proves **integrity** (record-and-replay against the pinned image
bytes and `stateRoot`); it does not prove that a factual claim is true.

`knolo receipt verify` (`verification/search.verify.json`):

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_1b55a9de30a94036b55960ff",
  "byteSha256": "738cdbb25f83e9055e512788bb855e0c4353899d807800f8656144ea1b76d307",
  "stateRoot": "sha256-47b744c9b5a0e145ba226e42721e32609e6261d19016ebb5616cacb010fc221c",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

`knolo receipt cite` (`verification/search.cite.json`):

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-b78810b7bc560d73374ad6ed52e3995e6a743f57d266134bd14c37d18bfb4af3",
  "pack": {
    "byteSha256": "738cdbb25f83e9055e512788bb855e0c4353899d807800f8656144ea1b76d307",
    "stateRoot": "sha256-47b744c9b5a0e145ba226e42721e32609e6261d19016ebb5616cacb010fc221c"
  }
}
```

Tampered query check (`verification/search.verify-tampered.json`): exits `1`
with `knolo: Receipt bundle query text does not match its plan.`

## License

Apache-2.0.
