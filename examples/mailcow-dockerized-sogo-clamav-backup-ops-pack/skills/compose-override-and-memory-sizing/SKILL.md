---
name: compose-override-and-memory-sizing
description: Size RAM cleanly for ClamAV/SOGo/MariaDB and preserve custom configs across mailcow updates.
---
# Compose Overrides, ClamAV/Solr Memory Sizing & Reverse Proxy

## Operational Guidance
- Never edit tracked mailcow files directly; place custom ports, reverse-proxy labels, and resource limits in docker-compose.override.yml and data/conf/*/extra.cf.
- Set SKIP_CLAMD or SKIP_SOLR intentionally on small (<4GB RAM) VPS hosts instead of letting the Linux OOM killer terminate MariaDB or Postfix mid-queue.
