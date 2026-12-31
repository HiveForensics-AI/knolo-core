---
name: blocksize-and-dblock-volume-sizing
description: Choose Duplicati --blocksize and --dblock-size upfront to keep local SQLite index databases fast on multi-TB backups.
---
# Upfront Blocksize & Remote Volume Sizing for Multi-TB Sets

## Operational Guidance
- Increase --blocksize from the 100 KB default to 1 MB or 2 MB (and --dblock-size to 50-200 MB) BEFORE the first run on terabyte-scale backups, because blocksize cannot be changed later and tiny blocks bloat the local SQLite database.
- Use smart retention (--retention-policy='1W:1D,4W:1W,12M:1M') with explicit --auto-compact-interval so remote S3/B2 buckets compact fragmented volumes cleanly without stalling nightly runs.
