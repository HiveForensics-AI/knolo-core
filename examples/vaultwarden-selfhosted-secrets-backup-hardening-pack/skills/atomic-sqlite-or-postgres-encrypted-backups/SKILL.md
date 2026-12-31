---
name: atomic-sqlite-or-postgres-encrypted-backups
description: Perform consistent SQLite online backups or pg_dump snapshots of Vaultwarden with rsa_key and attachments.
---
# Consistent Encrypted Vaultwarden Backups & Restore Drills

## Operational Guidance
- Back up the SQLite database using sqlite3 db.sqlite3 '.backup ...' (never raw cp on a live WAL file) together with rsa_key.pem, config.json, sends/, and attachments/, encrypting archives off-host with age or restic.
- Run periodic restore drills into an isolated container to confirm that vault items, file attachments, and organization collections decrypt cleanly.
