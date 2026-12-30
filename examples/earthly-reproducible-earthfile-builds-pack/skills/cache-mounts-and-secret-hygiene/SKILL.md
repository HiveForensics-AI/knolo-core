---
name: cache-mounts-and-secret-hygiene
description: Use RUN --mount=type=cache and --secret in Earthfiles without leaking credentials into final OCI layers.
---
# BuildKit Cache Mounts & Zero-Leak Secret Injection

## Operational Guidance
- Attach RUN --mount=type=cache,target=/root/.cache/go-build (or Cargo/pnpm/pip caches) for fast incremental compilation while keeping SAVE ARTIFACT and SAVE IMAGE outputs free of build caches.
- Pass private registry tokens or SSH keys strictly via RUN --secret or --ssh rather than ARG or ENV so sensitive values are never baked into image history or remote cache manifests.
