---
name: websocket-redis-ha-and-backups
description: Scale Outline WebSocket collaboration over Redis and back up PostgreSQL + S3 attachments consistently.
---
# Redis Collaborative Editing HA & Verified Wiki Backups

## Operational Guidance
- Back Outline with managed PostgreSQL (with pg_trgm/full-text extensions) and HA Redis so real-time Yjs/ProseMirror collaborative editing sessions synchronize cleanly across multiple app replicas.
- Schedule automated PostgreSQL backups synchronized with S3 bucket versioning (plus periodic Outline Markdown/JSON export archives) so knowledge-base content remains portable and recoverable.
