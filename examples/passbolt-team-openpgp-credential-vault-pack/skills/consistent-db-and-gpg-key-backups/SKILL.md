---
name: consistent-db-and-gpg-key-backups
description: Back up the Passbolt SQL database, server GPG keyring, JWT keys, and passbolt.php configuration atomically.
---
# Atomic Passbolt Database, GPG & JWT Recovery Backups

## Operational Guidance
- Always back up the MariaDB/PostgreSQL dump together with serverkey.asc, serverkey_private.asc, jwt.key, and passbolt.php in encrypted offsite archives so disaster recovery preserves every user's encrypted secret blobs.
- Test full restore into a staging host before executing major Passbolt version upgrades or migrating from MariaDB to PostgreSQL.
