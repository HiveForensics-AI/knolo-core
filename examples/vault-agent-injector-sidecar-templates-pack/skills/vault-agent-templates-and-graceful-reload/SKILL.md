---
name: vault-agent-templates-and-graceful-reload
description: Rotate dynamic database passwords and TLS certificates cleanly under Vault Agent using atomic template writes, agent-inject-command reloads, and dual-pool handling.
---
# Atomic Templates & Zero-Downtime Rotation

## Rotation Patterns
- Render structured config/TLS files using Vault Agent `agent-inject-template-*` (Consul Template writes atomically via temp file + rename so apps never read a half-written file), avoiding leaking secrets into shell environment variables (`/proc/<pid>/environ`).
- Pair dynamic certificate/config templates with `agent-inject-command-*` sending a graceful reload signal (e.g. `kill -HUP 1` for NGINX/Envoy with `shareProcessNamespace: true`) or file-watcher reload inside the app.
- Ensure database connection pools handle credential rotation cleanly (e.g. re-reading credentials on auth failure or rotating pools before Vault revokes the old lease at TTL expiry).
