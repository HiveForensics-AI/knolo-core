---
name: unstorage-drivers-and-runtime-config
description: Bind Nitro unstorage mount points to Redis/Cloudflare KV in production and inject secrets via runtimeConfig.
---
# Unstorage Production Drivers & Zero-Bake runtimeConfig

## Operational Guidance
- Mount Nitro storage namespaces cleanly in nitro.config.ts (memory/fs in dev, Redis/Upstash/Cloudflare KV in production) so cache and rate-limit state share cleanly across horizontally scaled replicas.
- Read API secrets strictly via useRuntimeConfig(event) backed by NITRO_* environment variables at runtime rather than baking secrets into build-time bundles.
