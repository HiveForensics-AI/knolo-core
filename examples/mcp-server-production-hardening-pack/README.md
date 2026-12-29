# MCP Server Production Hardening Knowledge Pack

An Apache-2.0 Lane 3 Knowledge Pack for the [Knolo Open-Source Challenge (#294)](https://github.com/HiveForensics-AI/knolo-core/issues/294).

It packs four operational checklists for hardening Model Context Protocol (MCP) servers into a deterministic, local-first V5 Knowledge Image mounted over `@knolo/mcp` with verifiable, redacted receipts:

1. `skills/transport-and-stdio-isolation/SKILL.md` — stdio JSON-RPC framing discipline, EOF shutdown, loopback binding, DNS rebinding / `Origin` checks, and TLS/OAuth controls.
2. `skills/tool-schema-and-capability-gating/SKILL.md` — strict JSON Schema validation, prototype-pollution & non-finite guards, read-only separation, symlink-safe path containment, and SSRF protection.
3. `skills/secret-redaction-and-audit-receipts/SKILL.md` — secret/PII hygiene, `sha256` + `stateRoot` image pinning, `knolo receipt export --redact`, and fail-closed tamper detection.
4. `skills/rate-limiting-and-incident-containment/SKILL.md` — concurrency/payload caps, idempotency keys, circuit breakers, deterministic error codes, and incident containment.

## Pinned V5 Knowledge Image

- **License:** Apache-2.0
- **Image:** `verification/skills.v5`
- **sha256:** `9636a60e863248dee60e00350d12dd60ee32f8e15798ff9043dce0c3227f5b7b`
- **stateRoot:** `sha256-ef2a8fafe68c1e5398e06c5dfec80fe275965a0f5dc90775c16ced55817515f1`

> A verified Knolo receipt proves cryptographic integrity and deterministic replay against the pinned image; it is not a security audit or compliance certification.

## Reproduce and Verify Locally

From the repository root:

```bash
npm ci
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/mcp-server-production-hardening-pack/verify.mjs
```

To rebuild `verification/skills.v5` from source skills in an isolated temporary publisher home:

```bash
node examples/mcp-server-production-hardening-pack/build.mjs
```

## What `verify.mjs` Checks

1. Verifies `verification/skills.v5` against the pinned `sha256` and `stateRoot` in `verification/pins.json` and this `README.md`.
2. Launches the local `@knolo/mcp` server over stdio (no hosted vector database, no remote proxy) and verifies `knolo_search`, `knolo_get`, `knolo_status`, and `knolo_verify`.
3. Runs a live `knolo_search` query, exports a caller-redacted portable receipt bundle (`knolo receipt export --redact`), verifies it (`knolo receipt verify --pack`), and generates a `knolo-verified-answer-v1` citation (`knolo receipt cite --pack`).
4. Confirms fail-closed tamper rejection when either `pack.byteSha256` or `pack.stateRoot` is mutated.
5. Writes all per-run temporary artifacts to `os.tmpdir()` so CI never dirties the working tree.
