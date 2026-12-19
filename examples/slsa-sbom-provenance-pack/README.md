# Software Supply-Chain SLSA v1.0 Provenance & SBOM Verification Pack

An original Apache-2.0 Knowledge Image for AI coding, release-engineering, and
security-review agents auditing software supply-chain attestations and CI/CD
release gates. It covers five high-impact supply-chain verification domains:
SLSA v1.0 in-toto Statement and `builder.id` / `buildType` / `externalParameters`
verification, artifact SHA-256/SHA-512 digest binding and multi-platform OCI
Image Index TOCTOU safety, CycloneDX / SPDX 2.3 / SPDX 3.0 SBOM completeness and
lockfile-vs-artifact drift auditing, SLSA v1.0 Build Level 3 isolation alongside
beyond-L3 hermetic and reproducible build hardening, and fail-closed CI/CD
release gate policy with separated Sigstore Trusted Root vs policy trust
boundaries, offline verification, and tamper-evident audit receipts.

All five skill notes were authored from scratch under Apache-2.0 with zero
private data, zero memory or transcripts, zero credentials, and zero hosted
dependencies.

## Pin

| Field   | Value                                                                     |
| ------- | ------------------------------------------------------------------------- |
| Scope   | `skills`                                                                  |
| SHA-256 | `ad6b3fe18ad255bff0047acd06d31f31a12bffa22b785378f9abe049ee3fd62c`        |
| State   | `sha256-fb67f50236333e4411f8fb1746574ea68277f784cb8dc63549c1ee1c7cecd65a` |
| Bytes   | 58,592                                                                    |
| Chunks  | 35                                                                        |
| License | Apache-2.0                                                                |

The committed public image is [`verification/skills.v5`](verification/skills.v5),
pinned in [`verification/pins.json`](verification/pins.json) alongside
[`verification/policy.json`](verification/policy.json) and
[`verification/export-report.json`](verification/export-report.json) (strictly
public scope without private export overrides; zero findings, zero overrides).

## Contents

| Skill                                                                                | What it covers                                                                                                                  |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| [`slsa-v1-provenance-verification`](skills/slsa-v1-provenance-verification/SKILL.md) | DSSE PAE check, in-toto v1 / SLSA v1.0 types, exact `builder.id` allowlist, `buildType` & `externalParameters`                  |
| [`artifact-digest-binding`](skills/artifact-digest-binding/SKILL.md)                 | SHA-256/SHA-512 byte binding, TOCTOU prevention, OCI Image Index vs child manifest disambiguation, hex traps                    |
| [`sbom-drift-and-completeness`](skills/sbom-drift-and-completeness/SKILL.md)         | CycloneDX, SPDX 2.3 JSON vs SPDX 3.0 JSON-LD completeness, PURL normalization, Go `go.mod`/`go.sum` & artifact drift, vendoring |
| [`hermetic-build-isolation`](skills/hermetic-build-isolation/SKILL.md)               | SLSA v1.0 Build L3 isolation & signed `builder.id` vs beyond-L3 hermetic offline builds, digest pinning, and reproducibility    |
| [`ci-gate-fail-closed-policy`](skills/ci-gate-fail-closed-policy/SKILL.md)           | `default: deny` gate matrix, Sigstore `trusted_root.json` vs verification policy trust boundary, offline verification, receipts |

## Rebuild and verify locally

From the repository root, after building workspace packages:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/slsa-sbom-provenance-pack/build.mjs
node examples/slsa-sbom-provenance-pack/verify.mjs
node --test examples/slsa-sbom-provenance-pack/verify.mjs
```

- [`build.mjs`](build.mjs) runs strictly inside an exclusive temporary directory
  created via `mkdtempSync`:
  - **Default / `--check` mode (read-only)**: rebuilds `skills/` with
    `knolo-box` (`--license Apache-2.0`, strictly public scope without private
    export overrides), verifies zero findings and zero overrides, and performs a
    byte-for-byte SHA-256, `stateRoot`, and `sourceDigest` drift check against
    the committed `verification/` artifacts without modifying the working tree
    (fails closed on any drift).
  - **Explicit `--refresh` mode** (`node examples/slsa-sbom-provenance-pack/build.mjs --refresh`):
    rebuilds and updates `verification/skills.v5`, `pins.json`, `policy.json`,
    and `export-report.json`, then mounts the refreshed image over `@knolo/mcp`
    stdio to record fresh `search.receipt.json`, `search.verify.json`,
    `search.cite.json`, and `search.verify-tampered.json` snapshots.
- [`verify.mjs`](verify.mjs) is strictly read-only against the repository
  working tree: it verifies `byteSha256`, `stateRoot`, and publish-safety
  invariants (`checkKnowledgePublishV5`), re-verifies the committed receipt
  bundle, starts a live `@knolo/mcp` stdio server to query and read back all
  five skills via `knolo_search` and paginated `knolo_get`, exports and verifies
  a fresh receipt with `knolo receipt verify` and `knolo receipt cite`, and
  asserts exit status `1` with explicit mismatch errors on both a tampered
  receipt query plan and a 1-byte corrupted image copy.

## Mount as a second agent (MCP stdio)

Point any MCP client at the committed image and policy files using absolute
paths:

```json
{
  "agentId": "supply-chain-auditor",
  "auditDir": "/absolute/path/to/audit",
  "mounts": [
    {
      "id": "skills",
      "path": "/absolute/path/to/examples/slsa-sbom-provenance-pack/verification/skills.v5",
      "sha256": "ad6b3fe18ad255bff0047acd06d31f31a12bffa22b785378f9abe049ee3fd62c",
      "stateRoot": "sha256-fb67f50236333e4411f8fb1746574ea68277f784cb8dc63549c1ee1c7cecd65a",
      "policyPath": "/absolute/path/to/examples/slsa-sbom-provenance-pack/verification/policy.json",
      "agents": ["supply-chain-auditor"],
      "principal": "box:reader"
    }
  ]
}
```

## Direct CLI verification output

Verify the committed redacted receipt bundle (`verification/search.receipt.json`):

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/slsa-sbom-provenance-pack/verification/search.receipt.json \
  --pack examples/slsa-sbom-provenance-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_20ec87c4a9294f8bafa3f1bc",
  "byteSha256": "ad6b3fe18ad255bff0047acd06d31f31a12bffa22b785378f9abe049ee3fd62c",
  "stateRoot": "sha256-fb67f50236333e4411f8fb1746574ea68277f784cb8dc63549c1ee1c7cecd65a",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

Generate the verified citation object (`verification/search.cite.json`):

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/slsa-sbom-provenance-pack/verification/search.receipt.json \
  --pack examples/slsa-sbom-provenance-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-40de878f4bd4297631331c023b1cfe93e65559adceeda1fa74e5c209c18e226a",
  "pack": {
    "byteSha256": "ad6b3fe18ad255bff0047acd06d31f31a12bffa22b785378f9abe049ee3fd62c",
    "stateRoot": "sha256-fb67f50236333e4411f8fb1746574ea68277f784cb8dc63549c1ee1c7cecd65a"
  }
}
```

Tampering with a query plan term fails closed (`verification/search.verify-tampered.json`):

```json
{
  "ok": false,
  "exitCode": 1,
  "error": "knolo: Receipt bundle query result mismatch: V5 query result root mismatch."
}
```

A receipt is an integrity check. It does not mean a claim is proven.

## License & Provenance Disclosure

- **License**: Apache-2.0 (`verification/export-report.json` confirms
  `"license": "Apache-2.0"`, zero findings, and zero overrides).
- **AI-assisted authoring disclosure**: The five original skill notes and
  deterministic build/verification scripts in this pack were authored with AI
  assistance, reviewed against SLSA v1.0, in-toto v1, CycloneDX, SPDX 2.3/3.0,
  Sigstore Trusted Root, and OCI Image Index specifications, and verified
  end-to-end against this repository's `@knolo/box`, `@knolo/mcp`, `@knolo/core`,
  and `@knolo/cli` packages with zero private data or credentials.
