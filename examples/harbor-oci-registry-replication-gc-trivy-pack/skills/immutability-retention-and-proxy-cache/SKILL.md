---
name: immutability-retention-and-proxy-cache
description: Eliminate Docker Hub rate limits and prevent silent tag overwrites.
---
# Tag Immutability, Tag Retention & Upstream Proxy Cache

## Operational Guidance
- Enable Harbor Tag Immutability rules on release tags (v*, sha-*) and configure automated Tag Retention policies keeping the latest N artifacts per repo.
- Create Harbor Proxy Cache projects for Docker Hub, ghcr.io, and quay.io so Kubernetes nodes pull reliably even during upstream registry incidents.
