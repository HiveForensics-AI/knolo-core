---
name: s3-upload-provider-and-cdn-csp
description: Avoid ephemeral container filesystem loss for media uploads.
---
# S3/R2 Upload Provider & Admin Panel CSP Configuration

## Operational Guidance
- Configure @strapi/provider-upload-aws-s3 pointing to S3/R2/MinIO with a custom CDN baseUrl and allow that domain explicitly in strapi::security Content-Security-Policy directives.
- Enable responsive image formats intentionally and bound upload sizeLimit to prevent memory exhaustion during Sharp image resizing.
