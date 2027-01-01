---
name: gravity-sqlite-and-teleporter-backups
description: Manage gravity.db schedules, regex domain groups, and versioned teleporter exports.
---
# Gravity SQLite Integrity & Teleporter Backups

## Operational Guidance
- Stagger weekly pihole -g gravity updates across primary and secondary nodes so a transient list mirror failure never empties both resolvers simultaneously.
- Automate pihole-FTL --teleporter archive exports to off-box storage and test SQLite integrity with sqlite3 /etc/pihole/pihole-FTL.db PRAGMA integrity_check.
