# Archive & XML Ingestion Security Pack

An original Apache-2.0 Knowledge Image for AI coding and security agents
auditing or building file-ingestion pipelines for ZIP, TAR, DOCX, XLSX, EPUB,
HTML, and SVG inputs. It covers six recurring failure modes: path traversal
(Zip Slip and sibling prefix escapes), decompression bombs and overlapping
entries, XML External Entities (XXE) and entity expansion, HTML/SVG active
content, spreadsheet XML/formula injection, and container polyglots with unsafe
temporary extraction.

The pack also includes [`check-entry.mjs`](check-entry.mjs), a zero-dependency
reference preflight module implementing the checks described in the skills.
All notes and tests are original synthetic content under Apache-2.0 with zero
private data, zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value                                                                     |
| ------- | ------------------------------------------------------------------------- |
| Scope   | `skills`                                                                  |
| SHA-256 | `c35fd886baf18a12dbf720138aeb8e69d8a4b0ec5dc9895b7573771ffca67ed3`        |
| State   | `sha256-be6301d6d84bff593f47540eeb12ec23ee427bb7b5b68254b52675b209b925e3` |
| Bytes   | 26,789                                                                    |
| Chunks  | 18                                                                        |
| License | Apache-2.0                                                                |

The committed image is [`verification/skills.v5`](verification/skills.v5),
pinned in [`verification/pins.json`](verification/pins.json) alongside
[`verification/policy.json`](verification/policy.json) and
[`verification/export-report.json`](verification/export-report.json).

## Contents

| Skill                                                                                   | What it covers                                                                |
| --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| [`zip-slip-path-traversal`](skills/zip-slip-path-traversal/SKILL.md)                    | Traversal segments, separator boundaries, drive/UNC paths, symlinks, `O_NOFOLLOW` |
| [`zip-bomb-and-entry-limits`](skills/zip-bomb-and-entry-limits/SKILL.md)                | Streamed byte caps, ratio/depth/entry limits, overlapping ZIP headers         |
| [`xml-xxe-and-entity-expansion`](skills/xml-xxe-and-entity-expansion/SKILL.md)          | `<!DOCTYPE>`/`<!ENTITY>` disabling, external schemas, encoding bypasses       |
| [`epub-svg-sanitization`](skills/epub-svg-sanitization/SKILL.md)                        | `<script>`, `<foreignObject>`, inline handlers, URI schemes, CSP sandboxing   |
| [`spreadsheet-xml-cell-safety`](skills/spreadsheet-xml-cell-safety/SKILL.md)            | Streaming XLSX parsing, sparse dimension DoS, external links, formula prefixes |
| [`polyglot-and-safe-extraction`](skills/polyglot-and-safe-extraction/SKILL.md)          | Magic-byte validation, EPUB/OOXML invariants, `mkdtemp` `0o700`, cleanup      |

## Rebuild and verify locally

From the repository root, after building the workspace packages:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/archive-xml-ingestion-security-pack/build.mjs
node examples/archive-xml-ingestion-security-pack/verify.mjs
node --test examples/archive-xml-ingestion-security-pack/pack.test.mjs
```

`build.mjs` runs `knolo-box init`, `build`, `status`, `knolo verify`, and
`knolo-box export --license Apache-2.0` from an isolated temporary publisher
home (`KNOLO_PACK_PUBLISHER` overrides it). `verify.mjs` mounts
`verification/skills.v5` over offline stdio `@knolo/mcp`, runs `knolo_search`
for `"Zip Slip sibling"`, exports a redacted `knolo-receipt-bundle-v1` bundle,
runs `knolo receipt verify` and `knolo receipt cite`, and asserts a byte-flipped
image copy is rejected.

## Mount configuration

To mount the committed pack directly with `@knolo/mcp`:

```json
{
  "agentId": "pack-reader",
  "auditDir": "/absolute/audit",
  "mounts": [
    {
      "id": "skills",
      "path": "/absolute/examples/archive-xml-ingestion-security-pack/verification/skills.v5",
      "sha256": "c35fd886baf18a12dbf720138aeb8e69d8a4b0ec5dc9895b7573771ffca67ed3",
      "stateRoot": "sha256-be6301d6d84bff593f47540eeb12ec23ee427bb7b5b68254b52675b209b925e3",
      "policyPath": "/absolute/examples/archive-xml-ingestion-security-pack/verification/policy.json",
      "agents": ["pack-reader"],
      "principal": "box:reader"
    }
  ]
}
```

## Recorded verification

Verify the committed redacted bundle
([`verification/search.receipt.json`](verification/search.receipt.json)):

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/archive-xml-ingestion-security-pack/verification/search.receipt.json \
  --pack examples/archive-xml-ingestion-security-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_fe2c594120464eec8b8ce53d",
  "byteSha256": "c35fd886baf18a12dbf720138aeb8e69d8a4b0ec5dc9895b7573771ffca67ed3",
  "stateRoot": "sha256-be6301d6d84bff593f47540eeb12ec23ee427bb7b5b68254b52675b209b925e3",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

Generate the citation object
([`verification/search.cite.json`](verification/search.cite.json)):

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/archive-xml-ingestion-security-pack/verification/search.receipt.json \
  --pack examples/archive-xml-ingestion-security-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-ee440049760a18229f200eb9cf80d4640c769a26514c27226d771deb420b3edb",
  "pack": {
    "byteSha256": "c35fd886baf18a12dbf720138aeb8e69d8a4b0ec5dc9895b7573771ffca67ed3",
    "stateRoot": "sha256-be6301d6d84bff593f47540eeb12ec23ee427bb7b5b68254b52675b209b925e3"
  }
}
```

Flipping one byte in a copy of `skills.v5` is rejected
([`verification/search.verify-tampered.json`](verification/search.verify-tampered.json)):

```text
knolo: Receipt bundle pack byte digest mismatch.
```

A receipt is an integrity check. It does not mean a claim is proven.

## License

Apache-2.0. See [`LICENSE`](LICENSE). `knolo-box export` reported zero findings
for the exported `skills` scope
([`verification/export-report.json`](verification/export-report.json)).
