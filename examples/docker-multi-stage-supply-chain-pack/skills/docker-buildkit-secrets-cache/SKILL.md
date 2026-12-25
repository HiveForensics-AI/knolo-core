---
name: docker-buildkit-secrets-cache
description: Keeping private registry tokens out of image layers using BuildKitSecretMount and deterministic layer ordering.
---

# Docker BuildKitSecretMount, Cache Mounts & Layer Hygiene

## Zero-Secret Image Layers
- Never pass tokens, SSH keys, or npm/pip credentials through `ARG` or `ENV` (both persist in `docker history` metadata); mount credentials transiently with `RUN --mount=type=secret,id=...` (BuildKitSecretMount).
- Combine `.dockerignore` (excluding `.git`, `.env`, `node_modules`, build caches) with `--mount=type=cache` for package managers so rebuilds stay fast without baking secrets or cache bloat into final layers.
