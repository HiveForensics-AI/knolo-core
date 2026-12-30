---
name: preset-portability-and-shutdown-hooks
description: Test target Nitro deployment presets (node-server, cloudflare-module, bun) in CI with clean close hooks.
---
# Multi-Runtime Preset Parity & Graceful Shutdown Hooks

## Operational Guidance
- Build and smoke-test the exact production Nitro preset (node-server, cloudflare-module, vercel, bun) in CI because edge runtimes lack Node fs/net APIs that work silently in local dev.
- Register nitroApp.hooks.hook('close', ...) plugins to drain database pools, flush OpenTelemetry spans, and close Redis clients cleanly on SIGTERM.
