# MCP Confused-Deputy Prevention pack

An Apache-2.0 Knowledge Image for agents and hosts that mount tools over MCP.
It covers the authorization traps that turn a privileged gateway into a
confused deputy: ambient credential misuse, missing audience binding on tool
tickets, flat tool namespaces across plugins, unattenuated delegation to
sub-agents, and session/origin splicing on shared transports.

The notes are original, written for this challenge under Apache-2.0. No model
calls and no private data were used. Memory and transcripts were never
exported.

## Pin

| Field   | Value                                                                  |
| ------- | ---------------------------------------------------------------------- |
| Scope   | `skills`                                                               |
| SHA-256 | `1d77c38ec6b5c485cb4300c9f8b0f48cf0c79712ccf3ed7911a22c26fb3c113e`     |
| State   | `sha256-27ef193bf39de52b389b9d088a4780292d0f811457eb28b1439403b2be9a5d6b` |
| Bytes   | 29,536                                                                 |
| Chunks  | 25                                                                     |
| License | Apache-2.0                                                             |

The committed image is `verification/skills.v5`; `verification/pins.json`
records the same pin. Rebuilding from `skills/` produces the same bytes when
the checkout uses LF line endings (the repository `.gitattributes` enforces
that).

## Contents

| Skill                         | What it covers                                                                 |
| ----------------------------- | ------------------------------------------------------------------------------ |
| `confused-deputy-basics`      | Principal vs deputy vs audience; fail closed outside the principal's grant     |
| `audience-binding`            | `aud` / `iss` / `exp` / `jti` on tool tickets; reject foreign audiences          |
| `tool-gateway-isolation`      | Principal tags on tools; Knolo `box:reader` mounts must not inherit writers     |
| `capability-attenuation`      | Child grants are strict subsets; re-bind audience and shorten expiry           |
| `mcp-origin-session-checks`   | Origin allow-lists, session binding, JSON-RPC id replay protection             |

## Rebuild

From the repository root, after the workspace packages are built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/mcp-confused-deputy-pack/build.mjs
```

`build.mjs` uses a temporary publisher home (`KNOLO_PACK_PUBLISHER`
overrides it), runs `knolo-box init`, `build`, `status`, `knolo verify`, and
`knolo-box export --license Apache-2.0` into `verification/`.

## Offline verification smoke

```bash
npm run build --workspace @knolo/core
node examples/mcp-confused-deputy-pack/verify.mjs
```

`verify.mjs` checks the pin, runs a local V5 query for `confused deputy`,
exports a redacted `knolo-receipt-bundle-v1`, runs `knolo receipt verify` and
`knolo receipt cite`, re-verifies the committed fixture
`verification/search.receipt.json`, and asserts that a tampered query plan
and a one-byte image flip both fail closed.

## Mount and query as a second agent

Only the committed files are needed. Point a mount config at
`verification/skills.v5` and `verification/policy.json`:

```json
{
  "agentId": "pack-reader",
  "auditDir": "/absolute/audit",
  "mounts": [
    {
      "id": "skills",
      "path": "/absolute/examples/mcp-confused-deputy-pack/verification/skills.v5",
      "sha256": "1d77c38ec6b5c485cb4300c9f8b0f48cf0c79712ccf3ed7911a22c26fb3c113e",
      "stateRoot": "sha256-27ef193bf39de52b389b9d088a4780292d0f811457eb28b1439403b2be9a5d6b",
      "policyPath": "/absolute/examples/mcp-confused-deputy-pack/verification/policy.json",
      "agents": ["pack-reader"],
      "principal": "box:reader"
    }
  ]
}
```

```bash
KNOLO_MCP_CONFIG=/absolute/knolo-mcp.json \
  node examples/mcp-confused-deputy-pack/query.mjs "confused deputy audience binding"
```

The query returns the receipt id. Export, verify, and cite it:

```bash
knolo receipt export <qr_...> --config knolo-mcp.json --redact --out search.receipt.json
knolo receipt verify search.receipt.json --pack verification/skills.v5
knolo receipt cite search.receipt.json --pack verification/skills.v5 \
  --out verified-answer.json
```

## Recorded verification

`verification/search.receipt.json` is a redacted query receipt for
`confused deputy audience binding` against this image. `knolo receipt verify`:

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_415b3cc55fab4913a97492f3",
  "byteSha256": "1d77c38ec6b5c485cb4300c9f8b0f48cf0c79712ccf3ed7911a22c26fb3c113e",
  "stateRoot": "sha256-27ef193bf39de52b389b9d088a4780292d0f811457eb28b1439403b2be9a5d6b",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

`knolo receipt cite` (`verification/verified-answer.json`):

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-6ecd341ee600e1176c05059957fc7efa36c893b866fb6a7636f5a93b50820c7c",
  "pack": {
    "byteSha256": "1d77c38ec6b5c485cb4300c9f8b0f48cf0c79712ccf3ed7911a22c26fb3c113e",
    "stateRoot": "sha256-27ef193bf39de52b389b9d088a4780292d0f811457eb28b1439403b2be9a5d6b"
  }
}
```

Tampering with the replayed query plan is rejected
(`verification/search.verify-tampered.json`):

```text
knolo: Receipt bundle query result mismatch: V5 query result root mismatch.
```

A receipt is an integrity check. It does not mean a claim is proven.

## License

Apache-2.0. The pack contains only synthetic, original notes; no memory,
transcripts, credentials, or private data. `knolo-box export` reported no
findings for the exported scope (`verification/export-report.json`).

Part of challenge issue #294 (Lane 3).
