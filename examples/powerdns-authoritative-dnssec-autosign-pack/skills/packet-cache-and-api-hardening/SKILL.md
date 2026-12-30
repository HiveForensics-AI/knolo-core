---
name: packet-cache-and-api-hardening
description: Tune PowerDNS packet-cache/query-cache TTLs and lock down the REST API key behind internal mTLS/VPN.
---
# Packet-Cache Tuning & REST API Security Hardening

## Operational Guidance
- Size cache-ttl, query-cache-ttl, and max-packet-cache-entries alongside distributor-threads so read-heavy public edge servers answer 99%+ of queries from memory without hammering SQL backends.
- Bind the PowerDNS webserver/API (api=yes) exclusively to internal management interfaces with strong rotated api-key secrets and alert on latency, servfail-packets, and backend query errors.
