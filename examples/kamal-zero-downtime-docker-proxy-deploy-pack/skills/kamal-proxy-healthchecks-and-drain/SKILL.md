---
name: kamal-proxy-healthchecks-and-drain
description: Configure Kamal proxy healthcheck paths, intervals, and drain_timeout for zero-drop rolling deployments.
---
# Zero-Downtime kamal-proxy Health Checks & Graceful Draining

## Operational Guidance
- Expose a fast, dependency-safe /up readiness endpoint configured under proxy.healthcheck in config/deploy.yml so kamal-proxy switches traffic to the new container only after it boots cleanly and drains existing requests up to drain_timeout.
- Enable proxy.ssl: true with automatic Let's Encrypt or explicit TLS certificates and verify forward_headers aligns with your upstream CDN (Cloudflare/Fastly) so client IP rate limits stay accurate.
