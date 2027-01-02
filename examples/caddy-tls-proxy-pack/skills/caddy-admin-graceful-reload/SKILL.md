# Caddy Admin API Security & Zero-Downtime Reloads

## Operational Rules
- Bind the Admin API strictly to `127.0.0.1:2019` or a Unix domain socket with filesystem permissions; never expose the unauthenticated admin listener on public interfaces.
- Validate candidate Caddyfiles with `caddy validate --adapter caddyfile` in CI before pushing updates to running instances.
- Use `grace_period` so in-flight WebSocket and streaming HTTP responses drain cleanly before old workers exit during reloads.
- Enable structured JSON access logging with request IDs and TLS handshake durations to diagnose reload and upstream latency regressions.

## Verification Checklist
- Run `caddy adapt` and `caddy validate` cleanly with zero warnings before every config rollout.
- Confirm long-lived connections survive `caddy reload` without abrupt TCP resets.\n