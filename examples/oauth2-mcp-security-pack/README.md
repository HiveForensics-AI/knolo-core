# OAuth 2.1 & MCP Security Audit Pack

An original Apache-2.0 Knowledge Image for AI coding and security agents
building or auditing OAuth 2.1 clients and MCP resource servers. It covers the
five highest-impact authorization hazards in agentic tool ecosystems: PKCE S256
and state/issuer binding, RFC 8707 Resource Indicators and strict `aud`
validation (preventing token passthrough), SSRF-safe RFC 9728 / DCR metadata
discovery, per-tool scope enforcement with step-up consent, and refresh token
rotation with OS keychain storage and receipt redaction.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value                                                                     |
| ------- | ------------------------------------------------------------------------- |
| Scope   | `skills`                                                                  |
| SHA-256 | `9314204d8476bc7d06922d872fd584d694086d1a8db4ecb241a79d80ed064dce`        |
| State   | `sha256-75dc9d9dc62e5f66cec62fa0a8e8cdcdc2edd0663c20b8c9204575d85a3e9b02` |
| Bytes   | 25,648                                                                    |
| Chunks  | 20                                                                        |
| License | Apache-2.0                                                                |

The committed image is `verification/skills.v5`, pinned in
`verification/pins.json` alongside `verification/policy.json` and
`verification/export-report.json`.

## Contents

| Skill                              | What it covers                                                                              |
| ---------------------------------- | ------------------------------------------------------------------------------------------- |
| `pkce-and-state-binding`           | PKCE S256 enforcement, exact `redirect_uri` match, 128-bit `state`, RFC 9207 `iss` check    |
| `resource-indicators-and-audience` | RFC 8707 `resource`, strict `aud` validation, no token passthrough, RFC 9728 metadata       |
| `ssrf-and-metadata-discovery`      | DNS-first private IP blocklist, manual redirect re-checks, RFC 7591 DCR URL validation      |
| `scope-minimization-and-consent`   | Per-`tools/call` scope checks, `insufficient_scope` 403, step-up consent, anti-clickjacking |
| `token-storage-and-rotation`       | Short-lived access tokens, refresh family reuse revocation, OS keychain, receipt redaction  |

## Rebuild and verify locally

From the repository root, after building workspace packages:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
node examples/oauth2-mcp-security-pack/build.mjs
node examples/oauth2-mcp-security-pack/verify.mjs
```

`verify.mjs` mounts `verification/skills.v5`, executes
`FROM chunk SEARCH "RFC 8707" LIMIT 5`, exports a redacted
`knolo-receipt-bundle-v1` (`verification/search.receipt.json`), runs
`knolo receipt verify` and `knolo receipt cite`, and asserts that a tampered
bundle fails closed.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/oauth2-mcp-security-pack/verification/search.receipt.json \
  --pack examples/oauth2-mcp-security-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_2026a1b2c3d4e5f60718293b",
  "byteSha256": "9314204d8476bc7d06922d872fd584d694086d1a8db4ecb241a79d80ed064dce",
  "stateRoot": "sha256-75dc9d9dc62e5f66cec62fa0a8e8cdcdc2edd0663c20b8c9204575d85a3e9b02",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/oauth2-mcp-security-pack/verification/search.receipt.json \
  --pack examples/oauth2-mcp-security-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-62348a8252d320f84ae0c97327a490fecb74364199429c3219984ff23568b5b0",
  "pack": {
    "byteSha256": "9314204d8476bc7d06922d872fd584d694086d1a8db4ecb241a79d80ed064dce",
    "stateRoot": "sha256-75dc9d9dc62e5f66cec62fa0a8e8cdcdc2edd0663c20b8c9204575d85a3e9b02"
  }
}
```

A receipt is an integrity check. It does not mean a claim is proven.
