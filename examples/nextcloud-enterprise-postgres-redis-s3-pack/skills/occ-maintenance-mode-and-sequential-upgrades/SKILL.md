---
name: occ-maintenance-mode-and-sequential-upgrades
description: Run occ maintenance:mode --on before backups/upgrades and execute occ db:add-missing-indices after every release.
---
# Safe occ Maintenance Mode, Backups & Sequential Upgrades

## Operational Guidance
- Always toggle occ maintenance:mode --on before taking paired PostgreSQL + data/config.php backups or upgrading, and step sequentially through one major Nextcloud version at a time (never skipping major versions).
- After each upgrade, run occ upgrade, occ db:add-missing-indices, occ db:add-missing-columns, and occ security:certificates / status checks before disabling maintenance mode.
