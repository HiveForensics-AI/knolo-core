---
name: append-only-ssh-ransomware-defense
description: Restrict BorgBackup SSH authorized_keys with --append-only and --restrict-to-path so compromised hosts cannot delete backups.
---
# Append-Only SSH Repositories & Ransomware Isolation

## Operational Guidance
- Configure the backup server SSH authorized_keys entry with command="borg serve --append-only --restrict-to-path /srv/borg/hostA" so even a root-compromised client host can only append archives and cannot purge historical snapshots.
- Run borg prune and borg compact exclusively from the trusted backup server side (or a separate privileged maintenance key) after verifying archive counts and unexpected delete anomalies.
