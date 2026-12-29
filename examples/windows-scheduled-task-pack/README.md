# Windows scheduled-task pack

An Apache-2.0 Knowledge Image for agents that create and diagnose Windows
Task Scheduler jobs. It covers the traps that make a scheduled task register
but not run, or run with the wrong working directory: action quoting,
single-action limits, run level and logon mode, reading the last result,
principal portability in XML, and batch file encoding.

The guidance was collected while registering and diagnosing `schtasks`
jobs on Windows and is offered back to this repository under Apache-2.0.
No model calls and no private data were used.

## Pin

| Field   | Value                                                                     |
| ------- | ------------------------------------------------------------------------- |
| Scope   | `skills`                                                                  |
| SHA-256 | `d98ec87aaeddca100d4329d9174e97741a6be42b08a7589394c1e241532f3d1f`        |
| State   | `sha256-17e1630481ca3afb050a621fe9085a96cafda5764144476f395408ebd0a7c24a` |
| Bytes   | 29,683                                                                    |
| Chunks  | 24                                                                        |
| License | Apache-2.0                                                                |

The image is rebuilt by `build.mjs` from `skills/`; `verification/pins.json`
records the pin. Rebuilding produces the same bytes when the checkout uses
LF line endings (the repository `.gitattributes` enforces that).

## Contents

| Skill                              | What it covers                                                  |
| ---------------------------------- | --------------------------------------------------------------- |
| `windows-schtasks-action-quoting`  | `/tr` quoting so spaced paths survive schtasks parsing          |
| `windows-schtasks-single-action`   | One action per `schtasks /create`; XML for multiple and workdir |
| `windows-schtasks-runlevel-logon`  | `/rl`, `/ru`, `/np`, `/it` decide unattended execution          |
| `windows-schtasks-last-result`     | Exit codes and the Task Scheduler operational log               |
| `windows-schtasks-xml-portability` | Machine-specific principals in exported task XML                |
| `windows-schtasks-encoding`        | OEM code page and BOM rules for `.cmd` action files             |

## Rebuild

From the repository root, after the workspace packages are built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/windows-scheduled-task-pack/build.mjs
```

`build.mjs` uses a temporary publisher home (`KNOLO_PACK_PUBLISHER`
overrides it), runs `knolo-box init`, `build`, `status`, `knolo verify`, and
`knolo-box export --license Apache-2.0` into `verification/`.

`generate.mjs` regenerates the recorded verification artifacts against a
rebuild of the image:

```bash
node examples/windows-scheduled-task-pack/generate.mjs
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
      "path": "/absolute/examples/windows-scheduled-task-pack/verification/skills.v5",
      "sha256": "d98ec87aaeddca100d4329d9174e97741a6be42b08a7589394c1e241532f3d1f",
      "stateRoot": "sha256-17e1630481ca3afb050a621fe9085a96cafda5764144476f395408ebd0a7c24a",
      "policyPath": "/absolute/examples/windows-scheduled-task-pack/verification/policy.json",
      "agents": ["pack-reader"],
      "principal": "box:reader"
    }
  ]
}
```

```bash
KNOLO_MCP_CONFIG=/absolute/knolo-mcp.json \
  node examples/windows-scheduled-task-pack/query.mjs "schtasks quoting"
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
`schtasks quoting` against this image, recorded against the pin above.
A rebuild must reproduce the same SHA-256 before these outputs apply.
`knolo receipt verify`:

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_bac5c58554d64495bcbfff44",
  "byteSha256": "d98ec87aaeddca100d4329d9174e97741a6be42b08a7589394c1e241532f3d1f",
  "stateRoot": "sha256-17e1630481ca3afb050a621fe9085a96cafda5764144476f395408ebd0a7c24a",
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
  "bundleSha256": "sha256-a56cffa5bd1c536ac973f3c7efa9dbe4e62941b8461415022f4623c7a23bc64b",
  "pack": {
    "byteSha256": "d98ec87aaeddca100d4329d9174e97741a6be42b08a7589394c1e241532f3d1f",
    "stateRoot": "sha256-17e1630481ca3afb050a621fe9085a96cafda5764144476f395408ebd0a7c24a"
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
