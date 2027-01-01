# FrankenPHP Modern PHP App Server, Caddy HTTP/3, Worker Mode & 103 Early Hints Pack

Original Apache-2.0 engineering runbook covering FrankenPHP embedded Caddyfile setup, long-lived worker memory hygiene, Mercure real-time hubs, and zero-downtime reloads.

## Included Skills
- `worker-mode-and-memory-leak-guards` - FrankenPHP Worker Mode & Max-Requests Memory Hygiene
- `caddyfile-http3-and-early-hints` - Caddyfile Automatic HTTPS, HTTP/3 & 103 Early Hints
- `graceful-reloads-and-prometheus-metrics` - Graceful Config Reloads & Caddy/PHP Observability

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 1f37f34716319804cb24ae23cfcc3cdec48d19c912142f77ff0d62bcb6ac05b8`)
- Verified `stateRoot`: `sha256-8cf5f180a80e9f161cfbb1742451869249d68429b8a7ff74f5842ce193f47fce`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/frankenphp-caddy-worker-mode-early-hints-pack/build.mjs
node examples/frankenphp-caddy-worker-mode-early-hints-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
