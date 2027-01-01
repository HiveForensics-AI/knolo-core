---
name: tls-authd-and-stats-observability
description: Secure NSQ TCP/HTTP endpoints and monitor channel depth and requeue rates.
---
# TLS Required Mode, Auth HTTP Hooks & Depth Alerts

## Operational Guidance
- Enable --tls-required=true with valid certificates and bind nsqd HTTP publish ports strictly to loopback/private VPC subnets or behind an --auth-http-address validator.
- Scrape nsqd /stats?format=json to alert on channel depth growth, timeout_count, and paused channels.
