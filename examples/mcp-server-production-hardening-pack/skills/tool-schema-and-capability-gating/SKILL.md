# MCP Tool Schema and Capability Gating

Use this checklist to harden MCP tool definitions, input validation, and filesystem or execution boundaries against prompt injection and malformed model arguments.

## Strict input validation and fail-closed defaults

1. Validate every tool argument at runtime against an explicit JSON Schema (with `additionalProperties: false` where feasible) before touching the filesystem, database, or network.
2. Reject non-finite numbers (`NaN`, `Infinity`, `-0` where inappropriate), null-byte strings, and unexpected prototype keys (`__proto__`, `constructor`, `prototype`).
3. Keep tools read-only by default. Separate read tools (search, get, verify, status) from write or external-action tools so hosts can grant read-only mounts without write risk.

## Filesystem and subprocess containment

1. Canonicalize all user- or model-supplied paths with realpath resolution and verify that the resolved path remains strictly inside an allowlisted root directory. Fail closed on symlink escapes.
2. Never pass model-controlled strings to a shell (`sh -c`, `cmd /c`). Invoke binaries directly with an explicit argument array (`spawn(bin, args, { shell: false })`).
3. Restrict outbound HTTP tools to an explicit hostname allowlist and block private/link-local IP ranges (RFC 1918, `169.254.169.254`, `127.0.0.0/8`, `::1`) to prevent SSRF.

## Least-privilege capability design

- Advertise the minimum set of tools needed for the task; avoid generic "run arbitrary command" or "read any file" tools in shared agent environments.
- Require explicit host confirmation or signed policy approval before executing irreversible actions (deleting data, sending messages, or moving funds).
