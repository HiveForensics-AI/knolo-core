# Helm OCI Chart Digest Pinning & Provenance Verification Pack

An original Apache-2.0 Knowledge Image for Kubernetes platform engineers hardening Helm chart delivery: OCI registry storage and SHA-256 digest pinning, `helm verify` / `.prov` PGP vs Cosign/Sigstore OCI signature verification, rendering & auditing templates before apply, and values/secret hygiene.

All notes were authored from scratch under Apache-2.0 with zero secrets, zero private data, zero `--allow-private`, and zero hosted vector database or external model dependencies. Build and receipt verification execute completely offline.

## Verified image pin

| Field | Value |
| --- | --- |
| Scope | `skills` |
| SHA-256 | `51833f17b6b52c3a674ec136796a462f63fe45e7460c12d4fee0eeae6f07ef90` |
| State root | `sha256-4864236955f86502b0b43cab75e172efa7a1120bfda83680816a8b4b7c4bc335` |
| Bytes | 12848 |
| Chunks | 9 |
| License | Apache-2.0 |

The committed image is `verification/skills.v5`, pinned in `verification/pins.json` alongside `verification/policy.json` and `verification/export-report.json`.

## Contents

| Skill | Coverage |
| --- | --- |
| `oci-chart-digest-pinning` | Pinning Helm OCI charts by immutable digest and Chart.lock hygiene |
| `provenance-and-oci-signatures` | Classic helm package --sign (.prov) vs Cosign/Sigstore OCI chart signing |
| `template-auditing-before-apply` | Auditing rendered manifests with helm template, kubeconform, and policy checks |
| `release-secrets-and-atomic-upgrades` | Protecting Helm release Secrets, --atomic/--wait flags, and CRD lifecycle traps |

## Rebuild and verify locally

From the repository root, with Node.js 20+ and workspace packages built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/helm-chart-provenance-pack/build.mjs
node examples/helm-chart-provenance-pack/smoke.mjs
```

`build.mjs` runs `knolo-box init`, `build`, `status`, `knolo verify`, and `knolo-box export --license Apache-2.0` inside an isolated temporary publisher home. `smoke.mjs` checks the Apache-2.0 license and README pin parity, verifies the committed sample receipt, mounts `verification/skills.v5` over the local `@knolo/mcp` stdio server, runs `knolo_search`, exports a fresh redacted receipt (`knolo receipt export --redact`), verifies and cites it (`knolo receipt verify` and `knolo receipt cite`), and confirms that tampering with `pack.byteSha256` fails integrity verification. Per-run smoke artifacts are written only to the OS temporary directory.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/helm-chart-provenance-pack/verification/search.receipt.json \
  --pack examples/helm-chart-provenance-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_225cd30bff1b4b8f9ece44c4",
  "byteSha256": "51833f17b6b52c3a674ec136796a462f63fe45e7460c12d4fee0eeae6f07ef90",
  "stateRoot": "sha256-4864236955f86502b0b43cab75e172efa7a1120bfda83680816a8b4b7c4bc335",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/helm-chart-provenance-pack/verification/search.receipt.json \
  --pack examples/helm-chart-provenance-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-9c831bc068afee933aaa969392225d4b03ebe4a9ffcb48b8bce7c9cec46d22ba",
  "pack": {
    "byteSha256": "51833f17b6b52c3a674ec136796a462f63fe45e7460c12d4fee0eeae6f07ef90",
    "stateRoot": "sha256-4864236955f86502b0b43cab75e172efa7a1120bfda83680816a8b4b7c4bc335"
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
