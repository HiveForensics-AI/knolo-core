# Kubernetes NetworkPolicy Default-Deny, DNS & CNI Enforcement Pack

An original Apache-2.0 Knowledge Image for Kubernetes platform and security engineers enforcing pod network segmentation: default-deny ingress/egress baseline policies, explicit CoreDNS egress exceptions, YAML array OR-vs-AND selector traps, and CNI enforcement verification.

All notes were authored from scratch under Apache-2.0 with zero secrets, zero private data, zero `--allow-private`, and zero hosted vector database or external model dependencies. Build and receipt verification execute completely offline.

## Verified image pin

| Field | Value |
| --- | --- |
| Scope | `skills` |
| SHA-256 | `a4ed39d1f9dcd6f5fbd859e7bae8cf1730fefd54c41e14902e6e59c2b02ac9eb` |
| State root | `sha256-d1e5243880892d396be7de940eb70f9a8e1a19318e8eda2f07af145f01894015` |
| Bytes | 12230 |
| Chunks | 8 |
| License | Apache-2.0 |

The committed image is `verification/skills.v5`, pinned in `verification/pins.json` alongside `verification/policy.json` and `verification/export-report.json`.

## Contents

| Skill | Coverage |
| --- | --- |
| `default-deny-and-additive-semantics` | Default-deny ingress/egress baselines and additive union rules |
| `yaml-selector-and-vs-or-traps` | Avoiding the fatal hyphen mistake between podSelector and namespaceSelector |
| `egress-dns-metadata-and-ipblock` | Allowing CoreDNS UDP/TCP 53, blocking cloud metadata 169.254.169.254, and ipBlock traps |
| `cni-enforcement-and-verification` | Verifying your CNI actually enforces NetworkPolicy and testing negative isolation |

## Rebuild and verify locally

From the repository root, with Node.js 20+ and workspace packages built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/kubernetes-networkpolicy-pack/build.mjs
node examples/kubernetes-networkpolicy-pack/smoke.mjs
```

`build.mjs` runs `knolo-box init`, `build`, `status`, `knolo verify`, and `knolo-box export --license Apache-2.0` inside an isolated temporary publisher home. `smoke.mjs` checks the Apache-2.0 license and README pin parity, verifies the committed sample receipt, mounts `verification/skills.v5` over the local `@knolo/mcp` stdio server, runs `knolo_search`, exports a fresh redacted receipt (`knolo receipt export --redact`), verifies and cites it (`knolo receipt verify` and `knolo receipt cite`), and confirms that tampering with `pack.byteSha256` fails integrity verification. Per-run smoke artifacts are written only to the OS temporary directory.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/kubernetes-networkpolicy-pack/verification/search.receipt.json \
  --pack examples/kubernetes-networkpolicy-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_4e1a8073624442b59c80542a",
  "byteSha256": "a4ed39d1f9dcd6f5fbd859e7bae8cf1730fefd54c41e14902e6e59c2b02ac9eb",
  "stateRoot": "sha256-d1e5243880892d396be7de940eb70f9a8e1a19318e8eda2f07af145f01894015",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/kubernetes-networkpolicy-pack/verification/search.receipt.json \
  --pack examples/kubernetes-networkpolicy-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-4f72b4763b0f8c696f283ac6a320e3310b99d23f62d3b5a0508317686a230370",
  "pack": {
    "byteSha256": "a4ed39d1f9dcd6f5fbd859e7bae8cf1730fefd54c41e14902e6e59c2b02ac9eb",
    "stateRoot": "sha256-d1e5243880892d396be7de940eb70f9a8e1a19318e8eda2f07af145f01894015"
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
