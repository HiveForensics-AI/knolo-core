---
name: s3-upload-offload-and-horizontal-ddp-routing
description: Move Rocket.Chat file uploads off MongoDB GridFS onto S3 and configure WebSocket sticky sessions.
---
# S3 Attachment Storage & WebSocket Load-Balancer Hygiene

## Operational Guidance
- Configure Amazon S3 / MinIO as the file upload storage engine instead of GridFS so gigabytes of images and video attachments never bloat MongoDB WiredTiger cache or slow replica sync.
- Enable WebSocket upgrade headers and sticky sessions (or Rocket.Chat microservices mode with NATS) on NGINX/HAProxy so multi-instance deployments maintain stable DDP real-time connections.
