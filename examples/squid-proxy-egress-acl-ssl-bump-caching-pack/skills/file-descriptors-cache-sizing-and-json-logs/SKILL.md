---
name: file-descriptors-cache-sizing-and-json-logs
description: Raise Squid max_filedescriptors, size memory/rock caches cleanly, and ship structured access logs to SIEM.
---
# File Descriptor Sizing, Cache Hygiene & SIEM Access Logs

## Operational Guidance
- Raise max_filedescriptors (and systemd LimitNOFILE=65536) for high-concurrency Kubernetes egress proxies, disabling on-disk caching (cache deny all) on pure security-filtering proxies to minimize latency and disk wear.
- Define a custom structured logformat capturing client IP, CONNECT host, HTTP status, bytes, and Squid hierarchy code, shipping access.log continuously to your SIEM.
