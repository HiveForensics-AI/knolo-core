---
name: least-privilege-zfs-allow-and-encrypted-raw-sends
description: Delegate narrow zfs allow permissions for Syncoid SSH users and use --sendoptions='w' for encrypted raw replication.
---
# Least-Privilege zfs allow Delegation & Raw Encrypted Sends

## Operational Guidance
- Delegate minimal ZFS permissions (zfs allow syncuser send,hold,bookmark on source; receive,create,mount,destroy on target) instead of permitting root SSH login for replication jobs.
- Pass --sendoptions='w' (raw send) when replicating ZFS native-encrypted datasets to untrusted offsite hosts so ciphertext streams directly without loading encryption keys on the backup target.
