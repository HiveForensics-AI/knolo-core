---
name: squid-fd-limits-logging-and-ha
description: Scale Squid egress gateways cleanly by tuning max_filedescriptors, disabling unnecessary disk caches, and logging full SNI/status metadata.
---
# Operational Scaling & Audit Logging

## Production Operations
- Raise `max_filedescriptors` (e.g. `65536`, matched by systemd `LimitNOFILE=65536`) and set `cache deny all` on pure security egress proxies to eliminate disk I/O bottlenecks.
- Configure structured `logformat` capturing `%ts.%03tu`, client IP (`%>a`), HTTP method (`%rm`), destination (`%ru` / `%ssl::>sni`), upstream IP (`%<a`), status (`%>Hs`), and `%Ss:%Sh` hierarchy codes for SIEM ingestion.
- Keep `via on` and `forwarded_for delete` on outbound gateways to detect proxy loops while avoiding leaking internal RFC1918 addresses externally.
