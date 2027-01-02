---
name: distroless-images-and-runtime-drift
description: Remove shells and package managers from production images while preserving incident debugging via ephemeral containers.
---
# Distroless Base Images, Ephemeral Debuggers & Drift Detection

## Minimal Runtime Footprint
- Ship compiled binaries in distroless or `scratch` runtime stages without `/bin/sh`, `curl`, or package managers so post-exploitation living-off-the-land toolchains fail immediately.
- Use `kubectl debug --target=<container>` ephemeral containers with RBAC auditing for break-glass troubleshooting rather than keeping debugging tools baked into production images.
