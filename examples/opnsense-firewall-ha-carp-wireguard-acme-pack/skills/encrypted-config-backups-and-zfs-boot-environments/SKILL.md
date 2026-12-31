---
name: encrypted-config-backups-and-zfs-boot-environments
description: Enable ZFS Boot Environments for instant upgrade rollbacks and schedule automated off-box XML config backups.
---
# ZFS Boot Environments & Encrypted Config.xml Backups

## Operational Guidance
- Install OPNsense on ZFS so every major firmware upgrade creates a ZFS Boot Environment (bectl) allowing one-reboot rollback if a NIC driver or plugin regresses.
- Configure automated encrypted config.xml backups (Git/Nextcloud/SFTP or OPNsense API pull) on every change so bare-metal hardware replacement restores identical VLANs, firewall aliases, and VPN keys in minutes.
