# Terraform / OpenTofu State Locking, Drift & Recovery Pack

An original Apache-2.0 Knowledge Image for infrastructure engineers managing Terraform and OpenTofu state safely: remote state locking and encryption, safe state refactoring (`moved`, `import`, `removed` blocks), stale lock triage without corruption, and drift detection + blast-radius isolation.

All notes were authored from scratch under Apache-2.0 with zero secrets, zero private data, zero `--allow-private`, and zero hosted vector database or external model dependencies. Build and receipt verification execute completely offline.

## Verified image pin

| Field | Value |
| --- | --- |
| Scope | `skills` |
| SHA-256 | `0f12630c3d189a9b1b08c5dad66aaafeeae62b6c64600d515ace69a7f7e0ac22` |
| State root | `sha256-39ef8d0a10e9b338318bfd97476d49b2f9d2ba51e0fcd8850d450392ffb342b5` |
| Bytes | 15912 |
| Chunks | 12 |
| License | Apache-2.0 |

The committed image is `verification/skills.v5`, pinned in `verification/pins.json` alongside `verification/policy.json` and `verification/export-report.json`.

## Contents

| Skill | Coverage |
| --- | --- |
| `remote-backend-locking-and-encryption` | Remote state locking, versioning, encryption at rest, and secret hygiene |
| `declarative-state-refactoring` | Using moved, import, and removed blocks instead of imperative state surgery |
| `stale-lock-triage-and-recovery` | Verifying dead locks before force-unlock and recovering corrupted state |
| `plan-apply-discipline-and-drift` | Saved plan artifacts, drift detection, and prevent_destroy guardrails |

## Rebuild and verify locally

From the repository root, with Node.js 20+ and workspace packages built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/terraform-state-locking-pack/build.mjs
node examples/terraform-state-locking-pack/smoke.mjs
```

`build.mjs` runs `knolo-box init`, `build`, `status`, `knolo verify`, and `knolo-box export --license Apache-2.0` inside an isolated temporary publisher home. `smoke.mjs` checks the Apache-2.0 license and README pin parity, verifies the committed sample receipt, mounts `verification/skills.v5` over the local `@knolo/mcp` stdio server, runs `knolo_search`, exports a fresh redacted receipt (`knolo receipt export --redact`), verifies and cites it (`knolo receipt verify` and `knolo receipt cite`), and confirms that tampering with `pack.byteSha256` fails integrity verification. Per-run smoke artifacts are written only to the OS temporary directory.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/terraform-state-locking-pack/verification/search.receipt.json \
  --pack examples/terraform-state-locking-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_2b2161dd77b849ceb6100a1d",
  "byteSha256": "0f12630c3d189a9b1b08c5dad66aaafeeae62b6c64600d515ace69a7f7e0ac22",
  "stateRoot": "sha256-39ef8d0a10e9b338318bfd97476d49b2f9d2ba51e0fcd8850d450392ffb342b5",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/terraform-state-locking-pack/verification/search.receipt.json \
  --pack examples/terraform-state-locking-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-9aec09d2aeea0db7a666009634251b86709c572778e86696ae5dd2346941cc97",
  "pack": {
    "byteSha256": "0f12630c3d189a9b1b08c5dad66aaafeeae62b6c64600d515ace69a7f7e0ac22",
    "stateRoot": "sha256-39ef8d0a10e9b338318bfd97476d49b2f9d2ba51e0fcd8850d450392ffb342b5"
  }
}
```

Tampering with `pack.byteSha256` in a copy of the receipt bundle is rejected (`verification/search.verify-tampered.json`):

```text
knolo: Receipt bundle pack byte digest mismatch.
```

A receipt is an integrity check. It does not mean a claim is proven.

## License

Apache-2.0. See [`LICENSE`](LICENSE). The pack contains original technical reference notes with zero private data or credentials (`verification/export-report.json` reports zero findings).
