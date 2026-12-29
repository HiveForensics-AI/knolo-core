# HashiCorp Vault / OpenBao PKI, Auth & Auto-Unseal Hardening Pack

An original Apache-2.0 Knowledge Image for security and platform engineers operating HashiCorp Vault / OpenBao: offline Root CA + short-lived Intermediate PKI engine mounts, workload auth via Kubernetes/OIDC/AppRole (retiring static root tokens), Raft integrated storage + KMS Auto-Unseal recovery keys, and audit-device fail-closed rules.

All notes were authored from scratch under Apache-2.0 with zero secrets, zero private data, zero `--allow-private`, and zero hosted vector database or external model dependencies. Build and receipt verification execute completely offline.

## Verified image pin

| Field | Value |
| --- | --- |
| Scope | `skills` |
| SHA-256 | `d4480e3a47da0207b3b0d3b20c229bf3405d6eff33483f842237524868343804` |
| State root | `sha256-3ad55cfbd611b9b2ac5831da76cf8cd3dd9f9cb4cbdca428accb8f4823cca839` |
| Bytes | 12449 |
| Chunks | 8 |
| License | Apache-2.0 |

The committed image is `verification/skills.v5`, pinned in `verification/pins.json` alongside `verification/policy.json` and `verification/export-report.json`.

## Contents

| Skill | Coverage |
| --- | --- |
| `pki-hierarchy-and-short-ttl-certs` | Offline Root CA, Vault Intermediate PKI mount, tight role bounds, and short TTLs |
| `workload-auth-and-root-token-hygiene` | Revoking initial root tokens, Kubernetes/JWT/OIDC auth, and AppRole SecretID wrapping |
| `raft-storage-and-kms-autounseal` | Integrated Raft storage snapshots, KMS Auto-Unseal recovery keys, and mlock/swap |
| `audit-devices-and-fail-closed-blocking` | Fail-closed audit logging, redundant audit devices, and preventing disk-full lockouts |

## Rebuild and verify locally

From the repository root, with Node.js 20+ and workspace packages built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/hashicorp-vault-pki-pack/build.mjs
node examples/hashicorp-vault-pki-pack/smoke.mjs
```

`build.mjs` runs `knolo-box init`, `build`, `status`, `knolo verify`, and `knolo-box export --license Apache-2.0` inside an isolated temporary publisher home. `smoke.mjs` checks the Apache-2.0 license and README pin parity, verifies the committed sample receipt, mounts `verification/skills.v5` over the local `@knolo/mcp` stdio server, runs `knolo_search`, exports a fresh redacted receipt (`knolo receipt export --redact`), verifies and cites it (`knolo receipt verify` and `knolo receipt cite`), and confirms that tampering with `pack.byteSha256` fails integrity verification. Per-run smoke artifacts are written only to the OS temporary directory.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/hashicorp-vault-pki-pack/verification/search.receipt.json \
  --pack examples/hashicorp-vault-pki-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_6f2d175f6f624b66af2d12aa",
  "byteSha256": "d4480e3a47da0207b3b0d3b20c229bf3405d6eff33483f842237524868343804",
  "stateRoot": "sha256-3ad55cfbd611b9b2ac5831da76cf8cd3dd9f9cb4cbdca428accb8f4823cca839",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/hashicorp-vault-pki-pack/verification/search.receipt.json \
  --pack examples/hashicorp-vault-pki-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-1158152ee7fd53b8610dd750ade559676f629273427b0157b31c49e7f24e7b9e",
  "pack": {
    "byteSha256": "d4480e3a47da0207b3b0d3b20c229bf3405d6eff33483f842237524868343804",
    "stateRoot": "sha256-3ad55cfbd611b9b2ac5831da76cf8cd3dd9f9cb4cbdca428accb8f4823cca839"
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
