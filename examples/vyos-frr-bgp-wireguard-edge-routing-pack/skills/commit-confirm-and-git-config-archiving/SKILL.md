---
name: commit-confirm-and-git-config-archiving
description: Always use VyOS commit-confirm on remote firewall/routing changes and archive config.boot revisions off-box.
---
# Remote-Safe commit-confirm & Automated Config Archiving

## Operational Guidance
- Apply every remote firewall, NAT, or routing change with commit-confirm 5 (explicitly running confirm + save only after verifying SSH/BGP reachability) so a misconfigured rule automatically rolls back instead of bricking remote access.
- Configure system config-management commit-archive location (SFTP/SCP/Git) with commit-revisions 50 so every configuration change is auditable and instantly diffable via compare.
