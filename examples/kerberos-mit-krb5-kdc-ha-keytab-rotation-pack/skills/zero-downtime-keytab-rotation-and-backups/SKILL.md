---
name: zero-downtime-keytab-rotation-and-backups
description: Rotate service keytabs without invalidating live tickets and safeguard the KDC stash.
---
# Zero-Downtime Keytab Rotation & Master Key Backups

## Operational Guidance
- Use ktadd -norandkey or staged KVNO appends so old and new key versions coexist in /etc/krb5.keytab until existing service tickets expire, then prune old KVNOs with ktutil.
- Run kdb5_util dump encrypted off-host daily and store the KDC master password in an offline HSM/vault separate from database dumps.
