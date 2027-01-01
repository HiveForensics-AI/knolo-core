# `csv-financial-qa-guards` (Knolo Open-Source Challenge — Lane 3)

- **Challenge Reference:** `HiveForensics-AI/knolo-core#294` (Lane 3: reusable open Knowledge Pack + pinned V5 Knowledge Image + MCP mount + verified portable receipt bundle)
- **License:** Apache-2.0 (`LICENSE`)
- **Runtime:** Python >= 3.10 standard library only (`0` external dependencies, `0` PII, `0` network calls)

A reusable, zero-dependency, Apache-2.0 Knowledge Pack for deterministic financial CSV ingestion, reconciliation, CWE-1236 spreadsheet formula-injection defense, and zero-PII enforcement.

## Included Files
- `csv-financial-qa-guards.knolo` — Pinned policy-bound V5 Knowledge Image (`16,895` bytes; `sources`: `rules.md`, `guards.py`, `pack.json`; zero PII).
- `receipt-bundle.json` — Portable `knolo-receipt-bundle-v1` (`openclaw-knolo-query-v1`) exported via `@knolo/cli@6.2.11` from a real `@knolo/mcp@0.2.4` `knolo_search` query (`qr_9dc9244c18ce4a2c866978f7`). Zero personal paths, zero PII.
- `receipt-cite.json` — Verified `knolo-verified-answer-v1` citation object emitted by `knolo receipt cite`.
- `pack.json` — Machine-readable pack manifest & deterministic rule IDs.
- `rules.md` — Specification for agents and human reviewers.
- `guards.py` — Standard-library-only Python enforcement module.
- `test_guards.py` — Automated `unittest` verification suite (`11/11 PASS`).
- `LICENSE` — Apache-2.0.

## Pinned V5 Knowledge Image
- **Image file:** `csv-financial-qa-guards.knolo`
- **`byteSha256`:** `41c6da32045bc79d9be9adbf02d0bf4d12c0bf6facc550801b610d84e198bfff`
- **`stateRoot`:** `sha256-53814c8f4736ac1ede1defe7969edcadf7600bb692c9037aa0f814a8d0d381c1`
- **`policyRoot`:** `sha256-7e30728572fff9d9c95ccf4218515bc7ed47014a180c6237a0d682e9eb1f613b`
- **`receiptId`:** `qr_9dc9244c18ce4a2c866978f7` (query: `"CWE-1236"`, principal: `"mcp:reader"`)

## Verbatim Receipt Flow Outputs (`@knolo/cli@6.2.11` + `@knolo/mcp@0.2.4`)

### 1. `knolo receipt export qr_9dc9244c18ce4a2c866978f7 --config knolo-mcp.json --policy policy.json --out receipt-bundle.json`
```json
{"ok":true,"action":"export","out":"receipt-bundle.json","redactedCaller":false}
```

### 2. `knolo receipt verify receipt-bundle.json --pack csv-financial-qa-guards.knolo`
```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_9dc9244c18ce4a2c866978f7",
  "byteSha256": "41c6da32045bc79d9be9adbf02d0bf4d12c0bf6facc550801b610d84e198bfff",
  "stateRoot": "sha256-53814c8f4736ac1ede1defe7969edcadf7600bb692c9037aa0f814a8d0d381c1",
  "principal": "mcp:reader",
  "redactedCaller": false,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

### 3. `knolo receipt cite receipt-bundle.json --pack csv-financial-qa-guards.knolo --out receipt-cite.json`
```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-f6073a0c73364ecfd48757bb5b3b3a029e0912c36972487f1521e9306f568c03",
  "pack": {
    "byteSha256": "41c6da32045bc79d9be9adbf02d0bf4d12c0bf6facc550801b610d84e198bfff",
    "stateRoot": "sha256-53814c8f4736ac1ede1defe7969edcadf7600bb692c9037aa0f814a8d0d381c1"
  }
}
```

## Key Guarantees
1. **Exact `Decimal` Arithmetic (`ROUND_HALF_UP`)** — Zero IEEE-754 float drift (`0.10 + 0.20 == 0.30`).
2. **Strict Negative Preservation** — Parses `-79.00`, `-$79.00`, `$-79.00`, `- 79.00`, Unicode minus `\u221279.00`, and accounting parentheses `($79.00)` / `(79.00)` accurately without returning `-0.00`.
3. **Fail-Closed Numeric Validation** — Rejects `"abc"`, `"N/A"`, `"--79"`, `"((50))"`, `"$12.34.56"`, `"1.234,56"`, and non-USD prefixes (`€`, `£`, `USD `) instead of silently coercing to `0`.
4. **CWE-1236 Formula-Injection Defense** — Neutralizes text cells starting with `=`, `+`, `-`, `@`, `\t`, or `\r` while keeping numeric columns like `-79.00` unquoted as numbers.
5. **Atomic Batch Validation** — Rejects unclosed/stray quotes, empty/duplicate headers, missing/extra columns, and mixed good+bad batches with `BatchRejectedError`.
6. **Zero-PII Guard** — Blocks SSN/EIN/TIN/email/phone/passport/address headers and SSN/email value patterns.

## Run Tests
```bash
python -B test_guards.py
```
Result: `Ran 11 tests in 0.001s — OK` (`11/11 PASS`).

## Disclosure
AI-assisted open pack built deterministically with Python standard library only. Zero external dependencies, zero PII, zero network calls.
