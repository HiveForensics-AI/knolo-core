# Linux systemd Unit Sandboxing & Hardening Pack

An original Apache-2.0 Knowledge Image covering Linux systemd service unit sandboxing and least-privilege hardening: non-root identity and DynamicUser, filesystem namespace isolation, Linux capabilities and seccomp syscall filters, network address-family restrictions, and systemd-analyze security scoring.

All notes were authored from scratch under Apache-2.0 with zero secrets, zero private data, zero `--allow-private`, and zero hosted vector database or external model dependencies. Build and receipt verification execute completely offline.

## Verified image pin

| Field | Value |
| --- | --- |
| Scope | `skills` |
| SHA-256 | `221d90fb34c1a3e31ea51193085c474c49c75efb67cc083727bdfe43e1ab8b84` |
| State root | `sha256-6f817e9ac3001221b1ae41f91f714a24f42a93d24e2780e44399fe8b5ead935c` |
| Bytes | 16731 |
| Chunks | 12 |
| License | Apache-2.0 |

The committed image is `verification/skills.v5`, pinned in `verification/pins.json` alongside `verification/policy.json` and `verification/export-report.json`.

## Contents

| Skill | Coverage |
| --- | --- |
| `identity-and-privilege-dropping` | Non-root users, DynamicUser, and NoNewPrivileges |
| `filesystem-namespace-isolation` | ProtectSystem, PrivateTmp, ReadWritePaths, and kernel mounts |
| `capabilities-and-syscall-filtering` | CapabilityBoundingSet, AmbientCapabilities, and SystemCallFilter |
| `network-namespaces-and-verification` | RestrictAddressFamilies, IPAddressAllow, and systemd-analyze security |

## Rebuild and verify locally

From the repository root, with Node.js 20+ and workspace packages built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/systemd-unit-hardening-pack/build.mjs
node examples/systemd-unit-hardening-pack/smoke.mjs
```

`build.mjs` runs `knolo-box init`, `build`, `status`, `knolo verify`, and `knolo-box export --license Apache-2.0` inside an isolated temporary publisher home. `smoke.mjs` checks the Apache-2.0 license and README pin parity, verifies the committed sample receipt, mounts `verification/skills.v5` over the local `@knolo/mcp` stdio server, runs `knolo_search`, exports a fresh redacted receipt (`knolo receipt export --redact`), verifies and cites it (`knolo receipt verify` and `knolo receipt cite`), and confirms that tampering with `pack.byteSha256` fails integrity verification. Per-run smoke artifacts are written only to the OS temporary directory.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/systemd-unit-hardening-pack/verification/search.receipt.json \
  --pack examples/systemd-unit-hardening-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_03311c70a3a1406c91c45a6d",
  "byteSha256": "221d90fb34c1a3e31ea51193085c474c49c75efb67cc083727bdfe43e1ab8b84",
  "stateRoot": "sha256-6f817e9ac3001221b1ae41f91f714a24f42a93d24e2780e44399fe8b5ead935c",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/systemd-unit-hardening-pack/verification/search.receipt.json \
  --pack examples/systemd-unit-hardening-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-58510b5c2396615bbde31ec669f0a03aec904496e02c55898455f07e447a587d",
  "pack": {
    "byteSha256": "221d90fb34c1a3e31ea51193085c474c49c75efb67cc083727bdfe43e1ab8b84",
    "stateRoot": "sha256-6f817e9ac3001221b1ae41f91f714a24f42a93d24e2780e44399fe8b5ead935c"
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
