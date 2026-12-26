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

| Field    | Value                                                              |
| -------- | ------------------------------------------------------------------ |
| Scope    | `skills`                                                           |
| SHA-256  | `1be1d3583d0fc9fbb7d34923d611a2a752edf2600672b55b3746b991a5edf501` |
| State    | `sha256-7153fda65e6f30a877e62f35954f52275f0a2037062c782c1cabe66545f0903c` |
| Bytes    | 27,287                                                             |
| Chunks   | 24                                                                 |
| License  | Apache-2.0                                                         |

The committed image is `verification/skills.v5`; `verification/pins.json`
records the same pin. Rebuilding from `skills/` produces the same bytes when
the checkout uses LF line endings (the repository `.gitattributes` enforces
that).

## Contents

| Skill                             | What it covers                                                     |
| --------------------------------- | ------------------------------------------------------------------ |
| `windows-line-endings`            | `core.autocrlf` and byte-hashed fixtures; `.gitattributes` policy  |
| `windows-npm-bin-shims`           | `PATHEXT` lookup and running `.cmd` shims through `cmd.exe`        |
| `windows-posix-test-assumptions`  | `/bin/bash`, permission bits, and `SIGTERM` semantics              |
| `windows-paths-in-regex`          | escaping paths for `RegExp`; GNU tar and drive letters             |
| `windows-home-and-env`            | `os.homedir()` reads `USERPROFILE`, not `HOME`                     |

## Run the offline check

Run all commands from the repository root with Node.js 20 or newer.
Install the workspace dependencies once. Use `npm.cmd` in Windows PowerShell
if your shell blocks `npm.ps1`. The smoke test uses the committed images and
the locally built MCP server and CLI.

```sh
npm ci --ignore-scripts
npm run build --workspace @knolo/core
npm run build --workspace @knolo/exchange
npm run build --workspace @knolo/mcp
node examples/windows-node-ci-pack/smoke.mjs
```

The test verifies and cites the saved receipt, then exports, verifies and
cites five fresh searches in a temporary directory. It mounts the Glama demo
alongside this image in both orders. Try `Windows refunds` to see why the
mount matters. Each image matches a different term and produces its own
receipt if both are searched. A different image called `skills` and two
ambiguous aliases for the right image are rejected before any search.

## Optional rebuild

In Windows PowerShell, use a disposable publisher home. The build clears
`.knolo` inside that home and writes to `examples/windows-node-ci-pack/verification/`.
The generated `export-report.json` includes the local output path.

```powershell
npm.cmd run build --workspace @knolo/box
$env:KNOLO_PACK_PUBLISHER = Join-Path $env:TEMP ("publisher-" + [guid]::NewGuid())
node examples/windows-node-ci-pack/build.mjs
```

## Mount and query as a second agent

Save this as `knolo-mcp.json` at the repository root. Replace the three
absolute paths. On Windows, use forward slashes in JSON, as in
`C:/work/knolo-core/examples/windows-node-ci-pack/verification/skills.v5`.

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

This example calls `knolo_verify` on all visible mounts, so use a small
config. It searches only the image matching both pins. A unique mount
may have any ID. If the same image is mounted more than once, name the
intended mount `skills`.
`hitCount` can be zero. `returned` lists the object IDs and half-open byte
ranges covered by the printed `receiptId`.

In PowerShell, run a new query and export its receipt. `--out` writes UTF-8
directly, including on Windows PowerShell 5.1.

```powershell
$env:KNOLO_MCP_CONFIG = (Resolve-Path -LiteralPath ./knolo-mcp.json).Path
$image = 'examples/windows-node-ci-pack/verification/skills.v5'
$bundle = Join-Path $env:TEMP ("search-" + [guid]::NewGuid() + ".json")
$result = node examples/windows-node-ci-pack/query.mjs "CRLF fixtures" | ConvertFrom-Json
if ($LASTEXITCODE -ne 0) { throw 'Search failed' }
node packages/cli/bin/knolo.mjs receipt export $result.receiptId --config $env:KNOLO_MCP_CONFIG --redact --out $bundle
if ($LASTEXITCODE -ne 0) { throw 'Export failed' }
node packages/cli/bin/knolo.mjs receipt verify $bundle --pack $image
if ($LASTEXITCODE -ne 0) { throw 'Verify failed' }
node packages/cli/bin/knolo.mjs receipt cite $bundle --pack $image
```

For a Bash query, use `KNOLO_MCP_CONFIG="$PWD/knolo-mcp.json" node examples/windows-node-ci-pack/query.mjs "CRLF fixtures"`.
Omitting the question runs `PATHEXT shim`, a different search.

## Recorded verification

`verification/search.receipt.json` records `CRLF fixtures`. Its three
excerpts contain 201, 313 and 248 bytes. With `maxExcerptBytes` set to
256 in the config, the middle range stops at byte 256. Both receipts
verify, but the shorter one omits the final 57 bytes of that passage.
New runs have their own receipt IDs and bundle digests.

The saved `knolo receipt verify` result follows.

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
