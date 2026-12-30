---
name: s3-database-backups-and-disk-pruning
description: Enable Coolify scheduled S3 backups for managed databases and automated Docker image/build-cache pruning.
---
# Automated S3 Database Backups & Disk-Usage Guardrails

## Operational Guidance
- Configure external S3-compatible backup destinations in Coolify for every PostgreSQL, MySQL, MongoDB, and Redis service (plus Coolify's own instance database) with retention caps and periodic restore tests.
- Enable Coolify scheduled Docker cleanup and disk-usage alert thresholds (e.g. 80%) so old container layers and build caches never silently fill root volumes.
