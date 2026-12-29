# MCP Transport and Stdio Isolation Hardening

Use this checklist when shipping a Model Context Protocol (MCP) server over stdio or Streamable HTTP. Transport bugs are the most common source of framing corruption, hung agent sessions, and local privilege escalation.

## Stdio transport discipline

1. Reserve `stdout` strictly for newline-delimited JSON-RPC 2.0 messages. Route all diagnostic logs, dependency banners, and stack traces to `stderr` or a structured file sink.
2. Reject or close cleanly on EOF of `stdin` so orphaned server processes do not linger after the host exits.
3. Enforce a hard maximum inbound message size (for example, 1–4 MiB) before parsing JSON so malformed or oversized frames cannot exhaust heap memory.
4. Set explicit per-request deadlines and abort in-flight child processes or I/O handles when the client cancels or disconnects.

## Local and remote HTTP transport controls

1. Bind local development and desktop MCP servers to loopback (`127.0.0.1` or `::1`), never `0.0.0.0`, unless explicitly configured behind an authenticated reverse proxy.
2. Validate both the `Origin` and `Host` headers on every HTTP request to block DNS rebinding and cross-site request forgery from browser tabs.
3. Require TLS 1.2+ and short-lived scoped tokens (such as OAuth 2.1 bearer tokens with audience binding) for any non-loopback deployment.
4. Disable permissive wildcard CORS (`Access-Control-Allow-Origin: *`) on servers that expose authenticated or mutating tools.

## Verification checks

- Run an automated stdio smoke test that sends `initialize`, `notifications/initialized`, `tools/list`, and a real `tools/call`, asserting that every line on `stdout` is valid JSON-RPC 2.0.
- Confirm that terminating the client closes the MCP server cleanly within 1 second with zero zombie subprocesses.
