---
name: container-resource-limits-and-healthchecks
description: Configure explicit CPU/memory limits, healthchecks, and build-server offloading for every Coolify service.
---
# Explicit Container Limits, Healthchecks & Build Offloading

## Operational Guidance
- Assign explicit memory and CPU limits plus HTTP healthcheck paths on every Coolify-managed service so zero-downtime Traefik/Caddy proxy cutovers succeed cleanly and one leaky container cannot freeze the host kernel.
- Attach a dedicated Coolify Build Server (or build immutable OCI images in GitHub Actions/Forgejo Actions and deploy by registry tag) so heavy Docker builds never steal CPU/RAM from live production traffic.
