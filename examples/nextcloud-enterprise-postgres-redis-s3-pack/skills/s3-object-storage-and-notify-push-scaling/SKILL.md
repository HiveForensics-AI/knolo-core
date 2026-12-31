---
name: s3-object-storage-and-notify-push-scaling
description: Pair Nextcloud with S3 primary object storage, notify_push high-performance backend, and tuned PHP-FPM pools.
---
# S3 Object Storage, notify_push & PHP-FPM Pool Tuning

## Operational Guidance
- Deploy the Rust notify_push daemon (Client Push app) alongside Redis and reverse-proxy /push WebSockets so desktop and mobile clients stop hammering PHP-FPM with 30-second polling requests.
- Tune PHP-FPM pm.max_children, memory_limit (512M+), and OPcache interned_strings_buffer + JIT settings to match container RAM without swapping.
