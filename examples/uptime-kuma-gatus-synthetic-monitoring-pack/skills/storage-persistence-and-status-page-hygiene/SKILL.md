---
name: storage-persistence-and-status-page-hygiene
description: Back Gatus with PostgreSQL/SQLite backups and keep internal probe URLs hidden from public status pages.
---
# Persistent Probe History & Public Status-Page Sanitization

## Operational Guidance
- Persist Gatus state in PostgreSQL (or backed-up SQLite with explicit retention limits) and sanitize public status page group names so internal hostnames, private IPs, and debug endpoints never leak publicly.
- Protect administrative Uptime Kuma / Gatus UIs behind SSO/VPN and never pass raw production API keys in query strings of synthetic health probes (use least-privilege read-only headers).
