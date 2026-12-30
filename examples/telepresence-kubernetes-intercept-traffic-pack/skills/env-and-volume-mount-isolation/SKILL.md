---
name: env-and-volume-mount-isolation
description: Mount remote Kubernetes service env vars and volumes read-only locally via Telepresence without leaking secrets.
---
# Scoped Remote Env Exports & Read-Only Volume Mounts

## Operational Guidance
- Export intercepted pod environment variables via telepresence intercept --env-file into a gitignored temporary path and delete it automatically after the debug session so cluster secrets never get committed.
- Mount remote Kubernetes ConfigMaps and Secrets under an explicit --mount directory while keeping local database/queue overrides pointed at isolated dev fixtures.
