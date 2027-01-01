---
name: tootctl-media-pruning-and-object-storage
description: Prevent federated remote media caches from filling disk or racking up S3 egress bills.
---
# tootctl Media Cache Pruning & S3/R2 Object Storage

## Operational Guidance
- Schedule nightly tootctl media remove --days=7, tootctl preview_cards remove --days=14, and tootctl statuses remove --days=90 via systemd timers.
- Serve Mastodon S3/R2 media behind a caching CDN with a custom S3_ALIAS_HOST domain so switching object storage providers never breaks existing post image URLs.
