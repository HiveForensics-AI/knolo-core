---
name: sqlite-wal-vs-postgres-scaling
description: Keep GoatCounter responsive on tiny VPS hosts or scale smoothly to millions of pageviews.
---
# SQLite WAL Mode vs PostgreSQL Scaling & Disk Hygiene

## Operational Guidance
- Use SQLite with WAL mode on fast local SSD for small-to-medium sites (hundreds of thousands of hits/month) and migrate to PostgreSQL when concurrent write volume grows.
- Run automated goatcounter db backup (or sqlite3 .backup) to off-box storage and prune old raw hit rows only after verifying aggregated stats tables.
