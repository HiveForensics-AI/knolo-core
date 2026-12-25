---
name: docker-multistage-distroless
description: Stripping compilers/shells with multi-stage distroless images, non-root USER directives, and immutable base digests.
---

# Docker Multi-Stage Distroless Runtime & Non-Root User Enforcement

## Minimal Runtime Surface
- Pin every FROM base image by immutable SHA-256 digest (`FROM gcr.io/distroless/static-debian12@sha256:...`) rather than mutable `:latest` or minor tags.
- Compile binaries and install build toolchains strictly in builder stages, copying only compiled artifacts and CA certificates into a non-root distroless or scratch runtime stage with explicit `USER 65532:65532`.
