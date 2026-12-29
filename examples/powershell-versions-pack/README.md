# PowerShell versions pack

An Apache-2.0 Knowledge Image for agents that write and diagnose
PowerShell on Windows machines where Windows PowerShell 5.1
(`powershell.exe`) and PowerShell 7+ (`pwsh`) are installed side by
side. It covers the differences that make a script work in one engine and
fail in the other: engine detection and `#Requires`, default file and pipe
encodings, execution policy scopes and Group Policy, Windows PowerShell-only
modules through `-UseWindowsPowerShell`, cmdlet and automatic-variable
differences, and which engine a WinRM session configuration gives a remote
script block.

The notes were collected by running the same probes under `powershell.exe`
5.1 and `pwsh` 7 on one Windows machine and are offered back to this
repository under Apache-2.0. No model calls and no private data were used.

## Pin

| Field   | Value                                                                     |
| ------- | ------------------------------------------------------------------------- |
| Scope   | `skills`                                                                  |
| SHA-256 | `8279759ec8887087c3a5886cb65db633bb40bbda0f78eb5e4f48c9578f85c29b`        |
| State   | `sha256-d0bc292bba23406a4c230f247788dc70505ab43c53c3dd0240a560ff34a0cbf1` |
| Bytes   | 39,634                                                                    |
| Chunks  | 23                                                                        |
| License | Apache-2.0                                                                |

The image is not committed. `build.mjs` rebuilds it from `skills/` and
writes `verification/skills.v5`, `verification/pins.json` (this pin), and
`verification/export-report.json`. Rebuilding produces the same bytes when
the checkout uses LF line endings (the repository `.gitattributes` enforces
that).

## Contents

| Skill                          | What it covers                                                           |
| ------------------------------ | ------------------------------------------------------------------------ |
| `powershell-version-detection` | `powershell.exe` is 5.1, `pwsh` is 7+; `$PSVersionTable.PSEdition`       |
| `powershell-encoding-defaults` | UTF-16LE and ANSI vs UTF-8 defaults; BOM-less scripts; `$OutputEncoding` |
| `powershell-execution-policy`  | Scope precedence, per-edition settings, `-ExecutionPolicy Bypass`        |
| `powershell-module-compat`     | Desktop-only modules through `-UseWindowsPowerShell` and its costs       |
| `powershell-cmdlet-diff`       | `$IsWindows`, `ConvertFrom-Json`, `$ErrorView` differences               |
| `powershell-invoke-command`    | Per-edition WinRM endpoints and `-ConfigurationName`                     |

## Rebuild

From the repository root, after the workspace packages are built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/powershell-versions-pack/build.mjs
```

`build.mjs` uses a temporary publisher home (`KNOLO_PACK_PUBLISHER`
overrides it), runs `knolo-box init`, `build`, `status`, `knolo verify`,
and `knolo-box export --license Apache-2.0` into `verification/`, then
records the image path and the pin relative to the pack so the committed
reports do not depend on the machine.

`generate.mjs` regenerates the recorded verification artifacts against the
rebuilt image:

```bash
node examples/powershell-versions-pack/generate.mjs
```

## Mount and query as a second agent

Build the image once with `build.mjs`, then point a mount config at the
rebuilt `verification/skills.v5` and `verification/policy.json`:

```json
{
  "agentId": "pack-reader",
  "auditDir": "/absolute/audit",
  "mounts": [
    {
      "id": "skills",
      "path": "/absolute/examples/powershell-versions-pack/verification/skills.v5",
      "sha256": "8279759ec8887087c3a5886cb65db633bb40bbda0f78eb5e4f48c9578f85c29b",
      "stateRoot": "sha256-d0bc292bba23406a4c230f247788dc70505ab43c53c3dd0240a560ff34a0cbf1",
      "policyPath": "/absolute/examples/powershell-versions-pack/verification/policy.json",
      "agents": ["pack-reader"],
      "principal": "box:reader"
    }
  ]
}
```

```bash
KNOLO_MCP_CONFIG=/absolute/knolo-mcp.json \
  node examples/powershell-versions-pack/query.mjs "powershell version"
```

The query returns the receipt id. Export, verify, and cite it from the
repository root:

```bash
knolo receipt export <qr_...> --config knolo-mcp.json --redact --out search.receipt.json
knolo receipt verify search.receipt.json --pack examples/powershell-versions-pack/verification/skills.v5
knolo receipt cite search.receipt.json --pack examples/powershell-versions-pack/verification/skills.v5 \
  --out verified-answer.json
```

## Recorded verification

`verification/search.receipt.json` is a redacted query receipt for
`powershell version` against this image, recorded against the pin above.
A rebuild must reproduce the same SHA-256 before these outputs apply.
`knolo receipt verify`:

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_c98b317f268b4708b00e8005",
  "byteSha256": "8279759ec8887087c3a5886cb65db633bb40bbda0f78eb5e4f48c9578f85c29b",
  "stateRoot": "sha256-d0bc292bba23406a4c230f247788dc70505ab43c53c3dd0240a560ff34a0cbf1",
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
  "bundleSha256": "sha256-ba7ace1400c2185f88ceb4a7b03c0c849c91a635314fc8722aaf53056bd464a0",
  "pack": {
    "byteSha256": "8279759ec8887087c3a5886cb65db633bb40bbda0f78eb5e4f48c9578f85c29b",
    "stateRoot": "sha256-d0bc292bba23406a4c230f247788dc70505ab43c53c3dd0240a560ff34a0cbf1"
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
