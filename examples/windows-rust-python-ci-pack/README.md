# Windows Rust (GNU), Python, and PowerShell 5.1 CI Pack

An Apache-2.0 Knowledge Image complementing `examples/windows-node-ci-pack` for
teams maintaining polyglot Rust, Python, and Node.js repositories on Windows 11.
It documents recurring portability failures outside Node itself:
`core.symlinks=false` checkouts and `EPERM` symlink creation, the
`stable-x86_64-pc-windows-gnu` Rust toolchain, Windows PowerShell 5.1 quoting
and UTF-16 redirection, Python `cp1252` stdio crashes, and deterministic
offline verification receipts with safe temp cleanup.

All guidance is original, written from direct Windows 11 verification runs, and
contributed under Apache-2.0 with no private data, credentials, or model calls.

## Pin

| Field   | Value                                                                     |
| ------- | ------------------------------------------------------------------------- |
| Scope   | `skills`                                                                  |
| SHA-256 | `dd9838312a038fabb911ec5391059f037bcae3609c342ffab07494d1e91a337b`        |
| State   | `sha256-d97409f6aff22ee349aa34754eedeed9e6995e8be382f8c0bb4b6ab304b7f0b0` |
| Bytes   | 36,037                                                                    |
| Chunks  | 30                                                                        |
| License | Apache-2.0                                                                |

The committed image is `verification/skills.v5`; `verification/pins.json`
records the same pin.

## Contents

| Skill                           | What it covers                                                                |
| ------------------------------- | ----------------------------------------------------------------------------- |
| `windows-git-symlinks`          | `core.symlinks=false` mode `120000` checks and `EPERM` symlink test handling |
| `windows-rust-gnu-toolchain`    | `x86_64-pc-windows-gnu` linker/PATH checks and `EXE_SUFFIX` integration tests |
| `windows-powershell51-quoting`  | `;` + `$LASTEXITCODE`, UTF-8 file args, `.cmd` shim quoting, no UTF-16 `>`    |
| `windows-python-stdio-utf8`     | `cp1252` `UnicodeEncodeError`, `reconfigure(encoding='utf-8')`, LF newlines  |
| `windows-verification-receipts` | LF pinning, child-exit temp cleanup (`EBUSY`), `--redact`, tamper checks     |

## Rebuild

From the repository root, after building `@knolo/core`, `@knolo/tools`,
`@knolo/box`, and `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core --workspace @knolo/tools --workspace @knolo/box --workspace @knolo/mcp
node examples/windows-rust-python-ci-pack/build.mjs
```

`build.mjs` runs `knolo-box init`, `build`, `status`, `knolo verify`, and
`knolo-box export --license Apache-2.0` into `verification/`. Private memory
and transcripts are excluded (`--allow-private` is never set).

## Mount, query, verify, and cite

Point an MCP config at `verification/skills.v5` and `verification/policy.json`:

```json
{
  "agentId": "pack-reader",
  "auditDir": "/absolute/audit",
  "mounts": [
    {
      "id": "skills",
      "path": "/absolute/examples/windows-rust-python-ci-pack/verification/skills.v5",
      "sha256": "dd9838312a038fabb911ec5391059f037bcae3609c342ffab07494d1e91a337b",
      "stateRoot": "sha256-d97409f6aff22ee349aa34754eedeed9e6995e8be382f8c0bb4b6ab304b7f0b0",
      "policyPath": "/absolute/examples/windows-rust-python-ci-pack/verification/policy.json",
      "agents": ["pack-reader"],
      "principal": "box:reader"
    }
  ]
}
```

```bash
KNOLO_MCP_CONFIG=/absolute/knolo-mcp-shared.json \
  node examples/windows-rust-python-ci-pack/query.mjs "core.symlinks"

node packages/cli/bin/knolo.mjs receipt verify \
  examples/windows-rust-python-ci-pack/verification/search.receipt.json \
  --pack examples/windows-rust-python-ci-pack/verification/skills.v5

node packages/cli/bin/knolo.mjs receipt cite \
  examples/windows-rust-python-ci-pack/verification/search.receipt.json \
  --pack examples/windows-rust-python-ci-pack/verification/skills.v5
```

## Offline smoke test

```bash
node --test examples/windows-rust-python-ci-pack/smoke.mjs
```

The smoke test verifies the raw SHA-256 against `verification/pins.json`, runs
`knolo verify`, validates `verification/search.receipt.json` with
`knolo receipt verify` and `knolo receipt cite`, confirms a tampered copy fails
with a digest mismatch, and queries the mounted image over stdio MCP.

## Recorded verification

`verification/search.receipt.json` is a redacted query receipt for
`core.symlinks` (`qr_3adaa0d591d549beb2d487ca`). `knolo receipt verify`
(`verification/search.verify.json`):

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_3adaa0d591d549beb2d487ca",
  "byteSha256": "dd9838312a038fabb911ec5391059f037bcae3609c342ffab07494d1e91a337b",
  "stateRoot": "sha256-d97409f6aff22ee349aa34754eedeed9e6995e8be382f8c0bb4b6ab304b7f0b0",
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
  "bundleSha256": "sha256-ca2eddfa0d77d4c139e692b7b0711a646d053f805d2723578ee2edea93cfe3d4",
  "pack": {
    "byteSha256": "dd9838312a038fabb911ec5391059f037bcae3609c342ffab07494d1e91a337b",
    "stateRoot": "sha256-d97409f6aff22ee349aa34754eedeed9e6995e8be382f8c0bb4b6ab304b7f0b0"
  }
}
```

Negative check (`verification/search.verify-tampered.json`):

```text
knolo: Receipt bundle pack byte digest mismatch.
```
