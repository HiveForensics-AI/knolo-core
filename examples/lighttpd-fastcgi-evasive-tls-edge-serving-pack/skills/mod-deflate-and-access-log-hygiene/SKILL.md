---
name: mod-deflate-and-access-log-hygiene
description: Serve pre-compressed brotli/gzip assets with zero CPU overhead and bounded log rotation.
---
# Compressed Static Asset Caching & Structured Logging

## Operational Guidance
- Enable mod_deflate with deflate.cache-dir pointing to fast tmpfs/local storage and serve pre-compressed .br/.gz bundles for immutable hashed assets.
- Validate config syntax with lighttpd -tt -f /etc/lighttpd/lighttpd.conf before reloading and rotate logs cleanly via copytruncate or SIGUSR1.
