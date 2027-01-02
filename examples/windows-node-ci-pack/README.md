# Windows Node CI pack

An Apache-2.0 Knowledge Image for agents that maintain Node.js projects on
Windows. It covers the portability traps that fail a suite before product
code runs: CRLF checkouts, npm `.cmd` shims, POSIX-only test assumptions,
Windows paths in regular expressions, and `HOME` versus `USERPROFILE`.

The guidance was collected while running the `@knolo/core`, `@knolo/cli`,
`@knolo/box`, and `@knolo/mcp` suites on Windows 11 and is offered back to
this repository under Apache-2.0. No model calls and no private data were
used.

## Pin

| Field   | Value                                                                     |
| ------- | ------------------------------------------------------------------------- |
| Scope   | `skills`                                                                  |
| SHA-256 | `1be1d3583d0fc9fbb7d34923d611a2a752edf2600672b55b3746b991a5edf501`        |
| State   | `sha256-7153fda65e6f30a877e62f35954f52275f0a2037062c782c1cabe66545f0903c` |
| Bytes   | 27,287                                                                    |
| Chunks  | 24                                                                        |
| License | Apache-2.0                                                                |

The committed image is `verification/skills.v5`; `verification/pins.json`
records the same pin. Rebuilding from `skills/` produces the same bytes when
the checkout uses LF line endings (the repository `.gitattributes` enforces
that).

## Install from Hub

The published Hub pack is `hiveforensicsai/windows-node-ci@1.0.0`. The
published sha256 is
`1be1d3583d0fc9fbb7d34923d611a2a752edf2600672b55b3746b991a5edf501`.

```bash
knolo add hiveforensicsai/windows-node-ci@1.0.0
```

## Contents

| Skill                            | What it covers                                                    |
| -------------------------------- | ----------------------------------------------------------------- |
| `windows-line-endings`           | `core.autocrlf` and byte-hashed fixtures; `.gitattributes` policy |
| `windows-npm-bin-shims`          | `PATHEXT` lookup and running `.cmd` shims through `cmd.exe`       |
| `windows-posix-test-assumptions` | `/bin/bash`, permission bits, and `SIGTERM` semantics             |
| `windows-paths-in-regex`         | escaping paths for `RegExp`; GNU tar and drive letters            |
| `windows-home-and-env`           | `os.homedir()` reads `USERPROFILE`, not `HOME`                    |

## Rebuild

From the repository root, after the workspace packages are built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/windows-node-ci-pack/build.mjs
```

`build.mjs` uses a temporary publisher home (`KNOLO_PACK_PUBLISHER`
overrides it), runs `knolo-box init`, `build`, `status`, `knolo verify`, and
`knolo-box export --license Apache-2.0` into `verification/`.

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
      "path": "/absolute/examples/windows-node-ci-pack/verification/skills.v5",
      "sha256": "1be1d3583d0fc9fbb7d34923d611a2a752edf2600672b55b3746b991a5edf501",
      "stateRoot": "sha256-7153fda65e6f30a877e62f35954f52275f0a2037062c782c1cabe66545f0903c",
      "policyPath": "/absolute/examples/windows-node-ci-pack/verification/policy.json",
      "agents": ["pack-reader"],
      "principal": "box:reader"
    }
  ]
}
```

```bash
node examples/windows-node-ci-pack/verify.mjs
```

`verify.mjs` checks the committed image against `verification/pins.json` and
the pin table above, runs the recorded `CRLF fixtures` query against the
mounted image under the committed policy, exports a redacted receipt with
`knolo receipt export --audit-dir`, verifies and cites it, and confirms that a
tampered replay is rejected. It writes only to an OS temporary directory. The
root `npm test` runs it.

To query as a second agent, export the receipt id the MCP server returns, then
verify and cite it:

```bash
knolo receipt export <qr_...> --config knolo-mcp.json --redact --out search.receipt.json
knolo receipt verify search.receipt.json --pack verification/skills.v5
knolo receipt cite search.receipt.json --pack verification/skills.v5 \
  --out verified-answer.json
```

## Recorded verification

`verification/search.receipt.json` is a redacted query receipt for
`PATHEXT shim` against this image. `knolo receipt verify`:

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_97275029c4344678b503d361",
  "byteSha256": "1be1d3583d0fc9fbb7d34923d611a2a752edf2600672b55b3746b991a5edf501",
  "stateRoot": "sha256-7153fda65e6f30a877e62f35954f52275f0a2037062c782c1cabe66545f0903c",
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
  "bundleSha256": "sha256-73206a322884277fd4cb74470ff1014d965c1f78f2165e14f7823710065569b7",
  "pack": {
    "byteSha256": "1be1d3583d0fc9fbb7d34923d611a2a752edf2600672b55b3746b991a5edf501",
    "stateRoot": "sha256-7153fda65e6f30a877e62f35954f52275f0a2037062c782c1cabe66545f0903c"
  }
}
```

Flipping one byte of a copy of the image is rejected
(`verification/search.verify-tampered.json`):

```text
knolo: Receipt bundle pack byte digest mismatch.
```

A receipt is an integrity check. It does not mean a claim is proven.

## License

Apache-2.0. The pack contains only synthetic, original notes; no memory,
transcripts, credentials, or private data. `knolo-box export` reported no
findings for the exported scope (`verification/export-report.json`).
