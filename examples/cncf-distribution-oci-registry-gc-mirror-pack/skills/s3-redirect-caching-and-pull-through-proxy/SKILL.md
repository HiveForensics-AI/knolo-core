---
name: s3-redirect-caching-and-pull-through-proxy
description: Offload layer downloads via S3 presigned redirects and deploy Distribution pull-through caches for Docker Hub limits.
---
# S3 Presigned Redirects & Pull-Through Registry Mirroring

## Operational Guidance
- Enable S3/GCS storage backend with redirect enabled (unless air-gapped network policies require proxy streaming) and Redis blobdescriptor caching so multi-node Kubernetes pulls scale effortlessly.
- Deploy a dedicated Distribution pull-through proxy mirror (proxy.remoteurl) for Docker Hub/GHCR so cluster autoscaling never hits upstream anonymous pull rate limits.
