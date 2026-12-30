---
name: scram-tls-and-online-graceful-reloads
description: Enforce TLS + SCRAM-SHA-256 in Odyssey and perform zero-drop upgrades via graceful_die_on_errors and SIGHUP.
---
# TLS/SCRAM Authentication & Zero-Drop Config Reloads

## Operational Guidance
- Enforce tls require with modern TLS 1.2/1.3 ciphers and authentication scram-sha-256 (or auth_query against a least-privilege lookup function) instead of plaintext/MD5 password files.
- Use Odyssey online reload (SIGHUP) for route and pool_size changes and inspect SHOW POOLS / SHOW SERVERS / SHOW STATS via the console database to verify zero leaked waiting clients.
