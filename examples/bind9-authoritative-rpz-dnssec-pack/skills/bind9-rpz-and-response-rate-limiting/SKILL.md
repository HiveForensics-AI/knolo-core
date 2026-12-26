---
name: bind9-rpz-and-response-rate-limiting
description: Protect BIND 9 resolvers and authoritative servers using Response Policy Zones (RPZ), qname-minimization, and Response Rate Limiting (RRL).
---
# RPZ Threat Blocking & Rate Limiting

## Resilience & Security
- Configure `response-policy` (RPZ) zones on recursive resolvers to sinkhole known C2/phishing domains with `CNAME .` (NXDOMAIN) and log RPZ hits via a dedicated `category rpz` channel.
- Enable `rate-limit { responses-per-second 10; window 5; slip 2; };` on public authoritative BIND 9 servers to neutralize UDP reflection attacks while letting legitimate clients fall back to TCP.
- Keep `qname-minimization relaxed;` enabled on recursive resolvers to reduce DNS query metadata exposure upstream.
