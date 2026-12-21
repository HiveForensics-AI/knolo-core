# MCP Rate Limiting, Timeouts, and Incident Containment

Use this checklist to protect MCP servers and downstream systems from runaway agent loops, resource exhaustion, and prompt-injected tool abuse.

## Resource caps and idempotency

1. Enforce per-session concurrency limits, token-bucket rate limits, and bounded result pagination (`limit` clamped to a safe maximum) on every tool.
2. Cap response payload sizes (for example, 64–256 KiB per tool call) and return structured truncation metadata rather than streaming unbounded blobs into the model context.
3. Require caller-supplied idempotency keys for any tool that triggers billing, state mutations, or external side effects so retries after timeouts cannot duplicate actions.

## Deterministic error handling and circuit breakers

1. Return machine-readable error codes (invalid input, permission denied, rate limited, upstream timeout) with `isError: true` so agents fail cleanly instead of retrying blindly.
2. Add circuit breakers on upstream dependencies and fail closed when policy files, pins, or verification stores cannot be read.
3. Log structured telemetry (tool name, duration, exit status, bytes returned, receipt ID) to `stderr` or an append-only audit sink without logging raw secrets.

## Incident containment playbook

- Maintain a single configuration switch to disable mutating tools or revoke a compromised mount without taking down read-only verification.
- When suspicious tool loops or prompt-injection attempts occur, preserve the audit directory receipts, rotate any potentially exposed credentials, and replay the exact receipt bundle offline during post-incident review.
