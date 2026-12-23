# Rootless Container & BuildKit Attestation Hardening Pack

An original Apache-2.0 Knowledge Image for platform and DevSecOps engineers hardening container builds and runtimes: rootless Docker/Podman user namespaces, BuildKit secret mounts and hermetic multi-stage builds, OCI digest pinning and SLSA/SBOM attestations, and runtime least-privilege flags.

All notes were authored from scratch under Apache-2.0 with zero secrets, zero private data, zero `--allow-private`, and zero hosted vector database or external model dependencies. Build and receipt verification execute completely offline.

## Verified image pin

| Field | Value |
| --- | --- |
| Scope | `skills` |
| SHA-256 | `debe995f4328cb0616a93ff2293fbf6a8fe4444dd4b27168b5c5187fe0b2848d` |
| State root | `sha256-28077d1037ffee336454b21b1be39bd68d77be848495a92ad325693e63aedcbb` |
| Bytes | 14674 |
| Chunks | 11 |
| License | Apache-2.0 |

The committed image is `verification/skills.v5`, pinned in `verification/pins.json` alongside `verification/policy.json` and `verification/export-report.json`.

## Contents

| Skill | Coverage |
| --- | --- |
| `rootless-user-namespaces` | Rootless Docker/Podman daemon isolation and subuid/subgid mapping |
| `buildkit-secrets-and-stages` | BuildKit --mount=type=secret, cache hygiene, and minimal runtime images |
| `oci-digest-pinning-and-attestations` | Immutable SHA-256 base-image pinning and BuildKit SBOM/provenance attestations |
| `runtime-hardening-flags` | Read-only rootfs, cap-drop ALL, no-new-privileges, and resource ceilings |

## Rebuild and verify locally

From the repository root, with Node.js 20+ and workspace packages built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/docker-rootless-buildkit-pack/build.mjs
node examples/docker-rootless-buildkit-pack/smoke.mjs
```

`build.mjs` runs `knolo-box init`, `build`, `status`, `knolo verify`, and `knolo-box export --license Apache-2.0` inside an isolated temporary publisher home. `smoke.mjs` checks the Apache-2.0 license and README pin parity, verifies the committed sample receipt, mounts `verification/skills.v5` over the local `@knolo/mcp` stdio server, runs `knolo_search`, exports a fresh redacted receipt (`knolo receipt export --redact`), verifies and cites it (`knolo receipt verify` and `knolo receipt cite`), and confirms that tampering with `pack.byteSha256` fails integrity verification. Per-run smoke artifacts are written only to the OS temporary directory.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/docker-rootless-buildkit-pack/verification/search.receipt.json \
  --pack examples/docker-rootless-buildkit-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_40a0a31c5d824a3ca20ce995",
  "byteSha256": "debe995f4328cb0616a93ff2293fbf6a8fe4444dd4b27168b5c5187fe0b2848d",
  "stateRoot": "sha256-28077d1037ffee336454b21b1be39bd68d77be848495a92ad325693e63aedcbb",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/docker-rootless-buildkit-pack/verification/search.receipt.json \
  --pack examples/docker-rootless-buildkit-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-7275038aca9087a5d56a3ea7d41f82e1dc2364c5e9b2df9953e6863c01f69473",
  "pack": {
    "byteSha256": "debe995f4328cb0616a93ff2293fbf6a8fe4444dd4b27168b5c5187fe0b2848d",
    "stateRoot": "sha256-28077d1037ffee336454b21b1be39bd68d77be848495a92ad325693e63aedcbb"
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
