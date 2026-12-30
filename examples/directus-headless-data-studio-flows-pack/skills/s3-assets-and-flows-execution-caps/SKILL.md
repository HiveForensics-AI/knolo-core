---
name: s3-assets-and-flows-execution-caps
description: Store Directus assets on S3 with bounded image transforms and protect Flows webhooks against SSRF/loops.
---
# S3 Asset Offload, Transform Limits & Safe Directus Flows

## Operational Guidance
- Configure STORAGE_LOCATIONS=s3 with explicit ASSETS_TRANSFORM_IMAGE_MAX_DIMENSION and preset-only transforms (ASSETS_TRANSFORM_PRESETS_ONLY=true) so malicious query parameters cannot CPU-exhaust Directus image resizing.
- Guard Directus Flows triggered on items.update against infinite recursion and restrict Flow webhook targets via IMPORT_IP_DENY_LIST (blocking RFC1918 and cloud metadata endpoints).
