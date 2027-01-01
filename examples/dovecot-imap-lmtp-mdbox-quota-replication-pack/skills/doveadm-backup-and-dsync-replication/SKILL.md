---
name: doveadm-backup-and-dsync-replication
description: Repair corrupted mailbox indexes and mirror mailboxes across HA nodes with dsync.
---
# doveadm Index Recovery & dsync Replication

## Operational Guidance
- Run doveadm -v backup -u user@example.com remote:backup-host for incremental off-site mailbox snapshots without locking active IMAP sessions.
- Monitor doveadm replicator status lag and verify mail_uid/mail_gid ownership consistency whenever migrating between storage volumes.
