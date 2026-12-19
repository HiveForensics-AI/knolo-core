# MCP Server Security & Hardening Pack

An original Apache-2.0 Knowledge Image for AI coding agents, reviewers, and
developers building or auditing Model Context Protocol (MCP) servers and hosts.
It covers the five highest-impact MCP server security failure modes: stdio
framing and subprocess shell injection, tool poisoning and schema rug-pulls,
localhost HTTP `Origin`/`Host` validation and DNS rebinding, filesystem symlink
and SSRF sandboxing, and least-privilege capability scoping with verifiable
redacted audit receipts.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies. `knolo-box export` reported zero
findings (`verification/export-report.json`).

## Pin

| Field   | Value                                                                     |
| ------- | ------------------------------------------------------------------------- |
| Scope   | `skills`                                                                  |
| SHA-256 | `12ecf192b9ea033eb755e706b962b26edbd48ca77995f14c14a5f2d47f2f3c84`        |
| State   | `sha256-7ffa3b7a70dd16f2cca8c268db109755b160447567950c3065f7b558f3a1c226` |
| Bytes   | 21,275                                                                    |
| Chunks  | 15                                                                        |
| License | Apache-2.0                                                                |

The committed image is `verification/skills.v5`, pinned in
`verification/pins.json` alongside `verification/policy.json` and
`verification/export-report.json`.

## Contents

| Skill                                 | What it covers                                                                       |
| ------------------------------------- | ------------------------------------------------------------------------------------ |
| `mcp-stdio-and-subprocess-safety`     | `stdout` JSON-RPC framing, fatal UTF-8 bounds, avoiding `shell: true`, env allowlist |
| `mcp-tool-poisoning-and-shadowing`    | Version pinning, tool-manifest hash checks, bidi/injection defenses, namespacing     |
| `mcp-http-origin-and-dns-rebinding`   | Loopback binding, `Origin`/`Host` validation, constant-time session bearer tokens    |
| `mcp-filesystem-and-ssrf-sandboxing`  | Symlink/junction containment (`lstat` + `realpath`), `wx` writes, manual redirects   |
| `mcp-capability-and-receipt-audit`    | Fail-closed schemas (`Object.hasOwn`), `default: deny` policy, redacted receipts     |

## Rebuild and verify locally

From the repository root, after building workspace packages:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
node examples/mcp-server-security-pack/build.mjs
node examples/mcp-server-security-pack/verify.mjs
```

`verify.mjs` mounts `verification/skills.v5`, verifies `sha256` and `stateRoot`
against `verification/pins.json`, checks that all five skills are retrievable
under `verification/policy.json`, exports a redacted `knolo-receipt-bundle-v1`
for `FROM chunk SEARCH "rebinding" LIMIT 5`, runs `knolo receipt verify` and
`knolo receipt cite`, verifies the committed `verification/search.receipt.json`,
and asserts that both a tampered receipt query plan and a 1-byte-flipped pack
copy fail verification.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/mcp-server-security-pack/verification/search.receipt.json \
  --pack examples/mcp-server-security-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_5ec001a2b3c4d5e6f708192a",
  "byteSha256": "12ecf192b9ea033eb755e706b962b26edbd48ca77995f14c14a5f2d47f2f3c84",
  "stateRoot": "sha256-7ffa3b7a70dd16f2cca8c268db109755b160447567950c3065f7b558f3a1c226",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/mcp-server-security-pack/verification/search.receipt.json \
  --pack examples/mcp-server-security-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-fad468e20020e0ee38447360cd52c0c2a339c6f16cbe67fe539f0d6f7fd8de9e",
  "pack": {
    "byteSha256": "12ecf192b9ea033eb755e706b962b26edbd48ca77995f14c14a5f2d47f2f3c84",
    "stateRoot": "sha256-7ffa3b7a70dd16f2cca8c268db109755b160447567950c3065f7b558f3a1c226"
  }
}
```

Tamper verification (`verification/search.verify-tampered.json`):

```json
{
  "ok": false,
  "tamperedReceipt": {
    "exitCode": 1,
    "error": "knolo: Receipt bundle query result mismatch: V5 query result root mismatch."
  },
  "tamperedPack": {
    "exitCode": 1,
    "error": "knolo: Receipt bundle pack byte digest mismatch."
  }
}
```

A receipt is an integrity check. It does not mean a claim is proven.

## License

Apache-2.0.
