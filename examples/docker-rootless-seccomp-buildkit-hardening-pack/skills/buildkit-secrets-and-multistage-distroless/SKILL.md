---
name: buildkit-secrets-and-multistage-distroless
description: Keep npm/pip/SSH tokens completely out of Docker image layers and shrink attack surface.
---
# BuildKit Secret Mounts & Minimal Distroless Images

## Operational Guidance
- Pass build-time private registry tokens exclusively via RUN --mount=type=secret,id=npmrc with BuildKit (DOCKER_BUILDKIT=1)—never ARG or ENV which persist in docker history.
- Use multi-stage builds copying only compiled binaries into distroless/scratch images with an explicit non-root USER directive and pinned base image @sha256 digests.
