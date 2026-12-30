---
name: client-server-mode-and-tenant-isolation
description: Run Chroma in dedicated client-server mode with explicit tenant/database scopes and bearer token auth.
---
# Client-Server Chroma Architecture & Multi-Tenant Scoping

## Operational Guidance
- Deploy Chroma in dedicated HTTP client-server mode behind TLS and bearer/token authentication rather than sharing an embedded SQLite persistent directory across multiple application pods.
- Isolate customers via Chroma native Tenants and Databases (or dedicated per-tenant collections) and keep embedding model name + dimension recorded in collection metadata so incompatible embeddings are never mixed.
