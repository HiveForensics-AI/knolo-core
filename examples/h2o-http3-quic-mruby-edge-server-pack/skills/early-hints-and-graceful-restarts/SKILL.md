---
name: early-hints-and-graceful-restarts
description: Accelerate browser first-paint with Link preload hints and reload configs cleanly.
---
# 103 Early Hints Preloading & Graceful Server Restarts

## Operational Guidance
- Pair header.add Link preload directives with http2-casper or 103 Early Hints on HTML entrypoints while testing cache behavior with upstream CDNs.
- Validate h2o.conf with h2o -t -c /etc/h2o/h2o.conf and monitor H2O status handler JSON metrics on loopback only.
