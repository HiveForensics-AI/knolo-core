---
name: wp-cli-backups-and-plugin-pinning
description: Manage core and plugin updates reproducibly with tested rollbacks.
---
# WP-CLI Atomic Backups & Composer Bedrock Pinning

## Operational Guidance
- Pin WordPress core and plugins declaratively (e.g., Composer/Bedrock) and run wp db export + wp-content/uploads off-box backups before every update.
- Audit wp plugin status and wp core verify-checksums regularly in CI/cron to catch unauthorized file tampering early.
