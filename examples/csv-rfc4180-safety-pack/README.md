# CSV RFC 4180 Safety Pack

An Apache-2.0 Knowledge Image and zero-dependency Node.js checker for agents
and developers that parse, validate, sanitize, or diff CSV files safely. It
covers the recurring failure modes behind broken spreadsheet imports and
corrupted reconciliation reports:

- RFC 4180 quoting (embedded commas, escaped `""`, and multiline fields)
- UTF-8 BOM (`0xEF 0xBB 0xBF`) stripping and strict UTF-8 decoding
- Spreadsheet formula injection (`=`, `+`, `-`, `@`, `\t`, `\r`, leading-space
  triggers) while permitting plain numeric values in declared numeric columns
- Leading-zero IDs, 16+ digit IEEE-754 precision loss, ambiguous dates, and
  European semicolon (`;`) delimiters
- Header uniqueness, row-width mismatches, duplicate primary keys, and
  deterministic synthetic-only fixtures

No private data or external packages are used.

## Pin

| Field   | Value                                                                      |
| ------- | -------------------------------------------------------------------------- |
| Scope   | `skills`                                                                   |
| SHA-256 | `ecff74a615d4808ec99c87f25ed704c567b6587db928d703368229acde177032`         |
| State   | `sha256-0e02e935fecc99f0609d5fb1db01965aaf3995595a010e9b8d2292523c96f825`  |
| Bytes   | 28,175                                                                     |
| Chunks  | 25                                                                         |
| License | Apache-2.0                                                                 |

The committed image is `verification/skills.v5`; `verification/pins.json`
records the same pin and `sourceDigest`
(`5510660a457373db403104b306c15021043653a40be93225cf9b08edf00f0682`).

## Contents

| Path                                   | What it provides                                                            |
| -------------------------------------- | --------------------------------------------------------------------------- |
| `skills/csv-rfc4180-quoting/SKILL.md`  | State-machine RFC 4180 parsing/quoting rules                                |
| `skills/csv-utf8-bom-and-encoding/`    | Single leading BOM stripping and fatal UTF-8 decoding                       |
| `skills/csv-formula-injection-guard/`  | Safe single-quote neutralization for untrusted formula triggers             |
| `skills/csv-type-and-locale-traps/`    | Leading zeros, 16+ digit IDs, ISO-8601 dates, and `;` delimiter detection   |
| `skills/csv-deterministic-roundtrip/`  | Unique headers, row-width checks, duplicate-key detection, synthetic rules  |
| `checker.mjs`                          | Zero-dependency RFC 4180 parser, sanitizer, serializer, and validator       |
| `checker.test.mjs`                     | Node built-in `node:test` suite covering all 5 skill rules (8 tests)        |
| `build.mjs` / `query.mjs`              | Rebuilds/exports the V5 image and queries it over stdio MCP (`@knolo/mcp`)  |
| `verification/`                        | `skills.v5`, `pins.json`, `policy.json`, redacted receipt, verified answer  |

## Run the checker tests

```bash
node --test examples/csv-rfc4180-safety-pack/checker.test.mjs
```

Observed on Windows (Node.js v24.21.0): **8 passed, 0 failed**.

## Rebuild and verify the Knowledge Image

From the repository root after building `@knolo/core`, `@knolo/box`, and
`@knolo/mcp`:

```bash
node examples/csv-rfc4180-safety-pack/build.mjs
```

Verify and cite the committed redacted receipt bundle:

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/csv-rfc4180-safety-pack/verification/search.receipt.json \
  --pack examples/csv-rfc4180-safety-pack/verification/skills.v5

node packages/cli/bin/knolo.mjs receipt cite \
  examples/csv-rfc4180-safety-pack/verification/search.receipt.json \
  --pack examples/csv-rfc4180-safety-pack/verification/skills.v5
```

## Recorded verification

`knolo receipt verify` (`verification/search.receipt.json`):

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_f97007f4681a468e8496ef87",
  "byteSha256": "ecff74a615d4808ec99c87f25ed704c567b6587db928d703368229acde177032",
  "stateRoot": "sha256-0e02e935fecc99f0609d5fb1db01965aaf3995595a010e9b8d2292523c96f825",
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
  "bundleSha256": "sha256-948a3e62c9e25712da6d7972f90eebc1f9b25b9f99edbbe3ea951229b8fec9e2",
  "pack": {
    "byteSha256": "ecff74a615d4808ec99c87f25ed704c567b6587db928d703368229acde177032",
    "stateRoot": "sha256-0e02e935fecc99f0609d5fb1db01965aaf3995595a010e9b8d2292523c96f825"
  }
}
```

A receipt is an integrity check. It does not mean a claim is proven.
`SATISFIED` means the evidence requirements were met.
