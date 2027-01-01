---
name: db-maintenance-and-clean-upgrades
description: Prevent session/cache table bloat and upgrade Roundcube without breaking custom plugins.
---
# Database Pruning, Plugin Pinning & Safe Upgrades

## Operational Guidance
- Run bin/cleandb.sh and bin/gc.sh via systemd timer so expired sessions, temp attachments, and deleted contact tombstones do not bloat PostgreSQL/MySQL.
- Back up config.inc.php and the Roundcube SQL database before running bin/installto.sh during security releases.
