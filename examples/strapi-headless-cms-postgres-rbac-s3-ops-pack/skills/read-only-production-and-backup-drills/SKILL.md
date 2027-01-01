---
name: read-only-production-and-backup-drills
description: Prevent runtime schema edits in production containers.
---
# Immutable Production Schema & Content Backups

## Operational Guidance
- Build the Strapi admin bundle in CI with NODE_ENV=production so Content-Type Builder stays disabled in production and all schema changes flow through Git.
- Schedule nightly PostgreSQL logical backups paired with versioned S3 buckets and test restore drills before major Strapi upgrades.
