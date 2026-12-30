---
name: multipart-streaming-and-proxy-tuning
description: Tune VersityGW multipart thresholds, reverse-proxy request buffering, and Prometheus observability.
---
# Streaming Multipart Throughput & Reverse-Proxy Guardrails

## Operational Guidance
- Disable request body buffering (proxy_request_buffering off in NGINX/Envoy) in front of VersityGW so multi-gigabyte S3 PUT and multipart uploads stream directly to POSIX storage without filling proxy scratch disks.
- Enable VersityGW structured access logs and Prometheus/StatsD metrics to track 5xx rates, slow POSIX stat/rename operations, and incomplete multipart upload cleanup.
