# Shell Quoting & Argument-Safety Pack

An original Apache-2.0 Knowledge Image for AI coding agents that build
terminal commands. It collects deterministic rules for safe argument passing:
how to embed a single quote in a single-quoted argument, when spaces and glob
characters must be quoted, how to expand shell variables without splitting or
globbing, and why an argv array / direct exec (`shell: false`) is preferred
over a concatenated shell string.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies. Every command fragment in the
skills is synthetic; the pack records positive and negative argument-passing
rules only, not reusable exploit payloads.

## Pin

| Field   | Value                                                                     |
| ------- | ------------------------------------------------------------------------- |
| Scope   | `skills`                                                                  |
| SHA-256 | `8efea5583bffd97de370691e82b4065df22babb38f27a86450c58321dfe5de88`        |
| State   | `sha256-1a22cdc6fa917e68a6f4bcad64d0a7a9783211c45b2f35636bace9f8d33598ff` |
| Bytes   | 34,849                                                                    |
| Chunks  | 28                                                                        |
| License | Apache-2.0                                                                |

The committed image is `verification/skills.v5`, pinned in
`verification/pins.json` alongside `verification/policy.json` and
`verification/export-report.json`. Rebuilding from the checked-out sources
(with LF line endings) reproduces the same SHA-256 and state root.

## Contents

| Skill                                  | What it covers                                                                 |
| -------------------------------------- | ------------------------------------------------------------------------------ |
| `single-quote-escaping`                | Embedding a literal `'` in a single-quoted POSIX sh / bash argument, `'\''` bridging, when double quotes are safer |
| `spaces-and-glob-chars`                | Quoting arguments with whitespace, glob characters (`* ? [ ]`), and metacharacters; `--` before positional args |
| `variables-and-metacharacters`         | Safe `"$var"` / `"$@"` expansion, `"$(command)"`, why untrusted values must not go into `eval` |
| `argv-arrays-over-shell-strings`       | Prefer argv arrays / direct exec (Node `shell: false`, Python list, Rust `Command`, shell arrays) over shell strings |

Scope note: the rules target POSIX `sh` and `bash`. Dialect-specific behavior
for zsh, dash, cmd.exe, and PowerShell is flagged in each skill rather than
generalized.

## Rebuild and verify locally

From the repository root, after installing workspace dependencies and
building the core and box packages:

```bash
npm install
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/tools
npm run build --workspace @knolo/mcp
node examples/shell-quoting-pack/build.mjs
node examples/shell-quoting-pack/verify.mjs
node examples/shell-quoting-pack/mcp-smoke.mjs
```

`build.mjs` initializes a temporary box publisher, builds the deterministic
V5 image, verifies it, and exports it to `verification/` under Apache-2.0.

`verify.mjs` mounts `verification/skills.v5`, runs two deterministic queries
(`FROM chunk SEARCH "argv" LIMIT 5` and
`FROM chunk SEARCH "single quote" LIMIT 5`), exports a redacted
`knolo-receipt-bundle-v1` (`verification/search.receipt.json`), runs
`knolo receipt verify` and `knolo receipt cite`, and asserts that a tampered
bundle is rejected (`verification/search.verify-tampered.json`).

`mcp-smoke.mjs` runs the real `@knolo/mcp` stdio server against the pinned
image (no model call, no network): it creates a temporary HOME/config/audit
directory with `knolo mount add`, performs the MCP `initialize` handshake and
`tools/list` (all four read-only tools), calls `knolo_status` and
`knolo_search` for `argv` and `single quote` (five hits each), then exports the
server-written audit receipts with `knolo receipt export --redact`, verifies
and cites both bundles, and checks that a tampered copy exits non-zero. Its
summary is committed at `verification/mcp-smoke.json`.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/shell-quoting-pack/verification/search.receipt.json \
  --pack examples/shell-quoting-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_20260a1b2c3d4e5f60718293",
  "byteSha256": "8efea5583bffd97de370691e82b4065df22babb38f27a86450c58321dfe5de88",
  "stateRoot": "sha256-1a22cdc6fa917e68a6f4bcad64d0a7a9783211c45b2f35636bace9f8d33598ff",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/shell-quoting-pack/verification/search.receipt.json \
  --pack examples/shell-quoting-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-f3aa64ff51fb196ce5aea81a3d6b22c272f0f34927b41291bb7c74f9d77c1d22",
  "pack": {
    "byteSha256": "8efea5583bffd97de370691e82b4065df22babb38f27a86450c58321dfe5de88",
    "stateRoot": "sha256-1a22cdc6fa917e68a6f4bcad64d0a7a9783211c45b2f35636bace9f8d33598ff"
  }
}
```

A receipt is an integrity check. It does not mean a claim is proven.

The committed receipt is produced deterministically by `verify.mjs` as a local
`auditor-demo` replay, then checked and cited through the repository CLI.


## Compliance and challenge notes

- **Lane:** Lane 3 — reusable open Knowledge Pack with verified receipt demo.
- **License:** Apache-2.0. The pack, its skills, and its scripts are
  contributed under the repository's Apache-2.0 terms; a copy of the license
  text is included in `LICENSE`; the entrant stands behind the Apache-2.0
  confirmation.
- **Private data:** none. No secrets, credentials, private memory, or private
  transcripts are included; the public submission does not use
  `--allow-private`.
- **Local-first:** the image is mounted and queried locally. No hosted vector
  database is introduced, no query is proxied through a new server, and the
  MCP server does not listen on a port.
- **AI disclosure:** this pack was built and tested with assistance from a
  disclosed AI coding agent; the human entrant is the submitter and is
  responsible for the submission and its Apache-2.0 commitment.
