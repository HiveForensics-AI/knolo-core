# FIDO2 CTAP2 Resident Keys, User Verification & Attestation Pack

An original Apache-2.0 Knowledge Image for authentication engineers implementing FIDO2 / CTAP2 hardware and platform authenticators: discoverable credentials (resident keys) and `rk` storage budgets, User Presence (`UP`) vs User Verification (`UV`) and PIN/biometric policies, attestation formats and FIDO MDS validation, and signCount cloning & backup-eligibility flags.

All notes were authored from scratch under Apache-2.0 with zero secrets, zero private data, zero `--allow-private`, and zero hosted vector database or external model dependencies. Build and receipt verification execute completely offline.

## Verified image pin

| Field | Value |
| --- | --- |
| Scope | `skills` |
| SHA-256 | `0222787cda37f736ce251f691a4ef3378c3428ceb220f81970b9500a8699a1c9` |
| State root | `sha256-9b28958ea9032173e7db046143c7f832e22fe68963593da37fe5d4349539db70` |
| Bytes | 12255 |
| Chunks | 8 |
| License | Apache-2.0 |

The committed image is `verification/skills.v5`, pinned in `verification/pins.json` alongside `verification/policy.json` and `verification/export-report.json`.

## Contents

| Skill | Coverage |
| --- | --- |
| `resident-keys-and-discoverable-creds` | Discoverable credentials (resident keys), credential IDs, and passkey sync flags |
| `user-presence-vs-user-verification` | Enforcing UP vs UV flags, CTAP2 clientPin/uvToken, and avoiding UV downgrade |
| `attestation-and-mds-verification` | Attestation statement formats (packed, tpm, apple, android-key) and FIDO MDS3 |
| `signcount-challenge-and-rpid-binding` | Challenge entropy/single-use, exact rpIdHash/origin binding, and signCount anomaly triage |

## Rebuild and verify locally

From the repository root, with Node.js 20+ and workspace packages built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/fido2-ctap2-authenticator-pack/build.mjs
node examples/fido2-ctap2-authenticator-pack/smoke.mjs
```

`build.mjs` runs `knolo-box init`, `build`, `status`, `knolo verify`, and `knolo-box export --license Apache-2.0` inside an isolated temporary publisher home. `smoke.mjs` checks the Apache-2.0 license and README pin parity, verifies the committed sample receipt, mounts `verification/skills.v5` over the local `@knolo/mcp` stdio server, runs `knolo_search`, exports a fresh redacted receipt (`knolo receipt export --redact`), verifies and cites it (`knolo receipt verify` and `knolo receipt cite`), and confirms that tampering with `pack.byteSha256` fails integrity verification. Per-run smoke artifacts are written only to the OS temporary directory.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/fido2-ctap2-authenticator-pack/verification/search.receipt.json \
  --pack examples/fido2-ctap2-authenticator-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_db751b2974aa42f48f5f9168",
  "byteSha256": "0222787cda37f736ce251f691a4ef3378c3428ceb220f81970b9500a8699a1c9",
  "stateRoot": "sha256-9b28958ea9032173e7db046143c7f832e22fe68963593da37fe5d4349539db70",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/fido2-ctap2-authenticator-pack/verification/search.receipt.json \
  --pack examples/fido2-ctap2-authenticator-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-23dc112a7c53fdd7b717fefd666383c827831f8beb1c2c52e6c05981a8aedbe5",
  "pack": {
    "byteSha256": "0222787cda37f736ce251f691a4ef3378c3428ceb220f81970b9500a8699a1c9",
    "stateRoot": "sha256-9b28958ea9032173e7db046143c7f832e22fe68963593da37fe5d4349539db70"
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
