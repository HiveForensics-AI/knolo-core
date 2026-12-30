---
name: agent-isolation-and-secret-scoping
description: Bind Woodpecker CI secrets to specific images and events while isolating untrusted PR runners.
---
# Image-Scoped Secrets & Pull-Request Runner Isolation

## Operational Guidance
- Restrict every sensitive Woodpecker secret (deploy keys, registry tokens) to exact allowed step images and push/tag events only, disabling pull_request exposure so untrusted forks cannot exfiltrate credentials.
- Run Woodpecker agents on Kubernetes or rootless Docker/Podman backends with explicit CPU/memory limits and WOODPECKER_BACKEND_DOCKER_VOLUMES restricted away from the host docker.sock.
