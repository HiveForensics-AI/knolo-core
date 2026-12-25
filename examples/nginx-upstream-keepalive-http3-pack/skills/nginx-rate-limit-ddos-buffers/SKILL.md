---
name: nginx-rate-limit-ddos-buffers
description: Configuring limit_req_zone burst/delay, client_max_body_size, and trusted real_ip headers against spoofing.
---

# NGINX limit_req Leaky Bucket, Request Buffers & Header Hardening

## Abuse Protection
- Use limit_req_zone with burst and delay (two-stage leaky bucket) instead of harsh zero-burst limits so legitimate browser asset bursts succeed while sustained scrapes get 429 Too Many Requests.
- Pin set_real_ip_from strictly to verified edge/LB CIDRs and enforce client_max_body_size, client_header_timeout, and large_client_header_buffers to block slowloris and payload-bloat attacks.
